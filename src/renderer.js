import {
  CRATE_LEN,
  DIAL_SPEEDS,
  getGateWindow,
  sampleBeltPosition,
} from './sim.js';

export const LOGICAL_WIDTH = 1000;
export const LOGICAL_HEIGHT = 560;
const BELT_WIDTH = 46;

const SPEED_COLORS = ['#ef5350', '#f0b44c', '#4fc3f7', '#38c97a'];

/**
 * Visual-only animation state (never affects simulation logic).
 */
export function createRenderState() {
  return {
    beltOffsets: new Map(),
    gateOpenAnim: new Map(),
    particles: [],
    lastDeliveredCount: 0,
    lastStatus: 'running',
    pulseTime: 0,
    hoveredDialIndex: -1,
  };
}

export function advanceRenderState(renderState, simState, dt) {
  renderState.pulseTime += dt;

  // Scroll belt chevrons when running
  if (simState.status === 'running') {
    for (const belt of simState.prepared.belts) {
      const speed = DIAL_SPEEDS[simState.dials[belt.dialIndex]];
      const prev = renderState.beltOffsets.get(belt.id) || 0;
      renderState.beltOffsets.set(belt.id, (prev + speed * dt) % 36);
    }
  }

  // Smoothly animate gate barrier arms
  for (const belt of simState.prepared.belts) {
    const gates = simState.prepared.gatesByBelt.get(belt.id);
    if (!gates) continue;
    for (const gate of gates) {
      const gw = getGateWindow(gate, simState.time);
      const target = gw.isOpen ? 1 : 0;
      const cur = renderState.gateOpenAnim.has(gate.id)
        ? renderState.gateOpenAnim.get(gate.id)
        : target;
      renderState.gateOpenAnim.set(gate.id, cur + (target - cur) * Math.min(1, dt * 16));
    }
  }

  // Spawn celebration splash particles when a crate delivers
  if (simState.deliveredCount > renderState.lastDeliveredCount) {
    renderState.lastDeliveredCount = simState.deliveredCount;
    for (const belt of simState.prepared.belts) {
      if (belt.nextBeltId === null) {
        const end = belt.points[belt.points.length - 1];
        spawnBurst(renderState, end.x, end.y, '#38c97a', 12, 70);
      }
    }
  }

  // Spawn collision sparks once when failing
  if (simState.status === 'failed' && renderState.lastStatus !== 'failed' && simState.failReason) {
    spawnBurst(renderState, simState.failReason.x, simState.failReason.y, '#ef5350', 20, 120);
  }
  renderState.lastStatus = simState.status;

  // Update particles
  const alive = [];
  for (const p of renderState.particles) {
    p.life -= dt;
    if (p.life > 0) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      alive.push(p);
    }
  }
  renderState.particles = alive;
}

function spawnBurst(renderState, x, y, color, count, maxSpeed) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const spd = maxSpeed * (0.35 + Math.random() * 0.65);
    renderState.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.55 + Math.random() * 0.35,
      maxLife: 0.9,
      radius: 2 + Math.random() * 2.5,
      color,
    });
  }
}

export function getViewportTransform(cssW, cssH) {
  const safeW = Math.max(1, cssW);
  const safeH = Math.max(1, cssH);
  const scale = Math.min(safeW / LOGICAL_WIDTH, safeH / LOGICAL_HEIGHT);
  return {
    scale,
    ox: (safeW - LOGICAL_WIDTH * scale) / 2,
    oy: (safeH - LOGICAL_HEIGHT * scale) / 2,
  };
}

/**
 * Draw the complete canal lockyard frame onto a full-bleed canvas viewport.
 */
export function renderGame(ctx, simState, level, renderState, viewport = {}) {
  const cssW = viewport.cssW || LOGICAL_WIDTH;
  const cssH = viewport.cssH || LOGICAL_HEIGHT;
  const dpr = viewport.dpr || 1;
  const { scale, ox, oy } = getViewportTransform(cssW, cssH);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  drawBackdrop(ctx, cssW, cssH, renderState.pulseTime);

  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  const { belts, gatesByBelt } = simState.prepared;

  // 1. Draw canal belts & turn rollers
  for (const belt of belts) {
    const dialVal = simState.dials[belt.dialIndex];
    const speed = DIAL_SPEEDS[dialVal];
    const offset = renderState.beltOffsets.get(belt.id) || 0;
    const isHovered = renderState.hoveredDialIndex === belt.dialIndex;
    drawBelt(ctx, belt, dialVal, speed, offset, isHovered);
  }

  // 2. Draw junctions, spawners, and exit docks
  drawEndpoints(ctx, simState, level, renderState.pulseTime);

  // 3. Draw crates with proximity / gate warnings
  for (const crate of simState.crates) {
    const belt = simState.prepared.beltMap.get(crate.beltId);
    const pos = sampleBeltPosition(belt, crate.s);
    const isFailedCrate =
      simState.failReason && simState.failReason.crateIds?.includes(crate.id);
    const warning = computeCrateWarning(crate, simState);
    drawCrate(ctx, crate, pos, isFailedCrate, warning);
  }

  // 4. Draw animated floodgates & countdown rings
  for (const belt of belts) {
    const gates = gatesByBelt.get(belt.id);
    if (!gates) continue;
    for (const gate of gates) {
      const openAmt = renderState.gateOpenAnim.get(gate.id) ?? 1;
      drawGate(ctx, belt, gate, simState.time, openAmt);
    }
  }

  // 5. Draw floating belt telemetry tags
  for (const belt of belts) {
    const dialVal = simState.dials[belt.dialIndex];
    const isHovered = renderState.hoveredDialIndex === belt.dialIndex;
    drawBeltBadge(ctx, belt, dialVal, isHovered);
  }

  // 6. Particles & failure marker
  drawParticles(ctx, renderState.particles);
  if (simState.status === 'failed' && simState.failReason) {
    drawFailureMarker(ctx, simState.failReason, renderState.pulseTime);
  }

  ctx.restore();
}

function computeCrateWarning(crate, simState) {
  const { beltMap, gatesByBelt } = simState.prepared;
  const belt = beltMap.get(crate.beltId);

  // Check approaching closed gate ahead
  const gates = gatesByBelt.get(crate.beltId);
  if (gates) {
    for (const g of gates) {
      const gw = getGateWindow(g, simState.time);
      const dist = g.s - crate.s;
      if (!gw.isOpen && dist > 0 && dist < 85) {
        return true;
      }
    }
  }

  // Check nearby crates on same/adjacent belts
  for (const other of simState.crates) {
    if (other.id === crate.id) continue;
    let d = Infinity;
    if (other.beltId === crate.beltId) {
      d = Math.abs(other.s - crate.s);
    } else {
      const ob = beltMap.get(other.beltId);
      if (belt.nextBeltId === ob.id) d = (belt.length - crate.s) + other.s;
      else if (ob.nextBeltId === belt.id) d = (ob.length - other.s) + crate.s;
      else if (belt.nextBeltId && belt.nextBeltId === ob.nextBeltId) {
        d = (belt.length - crate.s) + (ob.length - other.s);
      }
    }
    if (d < CRATE_LEN + 34) return true;
  }
  return false;
}

function drawBackdrop(ctx, w, h, pulseTime) {
  const grad = ctx.createRadialGradient(w * 0.45, h * 0.45, 40, w * 0.5, h * 0.5, w * 0.72);
  grad.addColorStop(0, '#102131');
  grad.addColorStop(1, '#08111a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle animated hydro-contours / ripples
  ctx.save();
  ctx.strokeStyle = 'rgba(79, 195, 247, 0.04)';
  ctx.lineWidth = 1;
  for (let y = 40; y < h; y += 80) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 40) {
      const wy = y + Math.sin(x * 0.015 + pulseTime * 0.7 + y * 0.02) * 5;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  // Precision blueprint grid
  ctx.strokeStyle = 'rgba(79, 195, 247, 0.045)';
  for (let x = 0; x <= w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Faint border corner calibration marks
  ctx.strokeStyle = 'rgba(142, 166, 189, 0.16)';
  ctx.lineWidth = 1.5;
  const m = 14;
  const c = 16;
  ctx.beginPath();
  ctx.moveTo(m, m + c); ctx.lineTo(m, m); ctx.lineTo(m + c, m);
  ctx.moveTo(w - m - c, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + c);
  ctx.moveTo(m, h - m - c); ctx.lineTo(m, h - m); ctx.lineTo(m + c, h - m);
  ctx.moveTo(w - m - c, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - c);
  ctx.stroke();
  ctx.restore();
}

function drawBelt(ctx, belt, dialVal, speed, offset, isHovered) {
  const pts = belt.points;
  const speedColor = SPEED_COLORS[dialVal];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Channel drop shadow
  ctx.save();
  ctx.translate(0, 5);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.lineWidth = BELT_WIDTH + 16;
  tracePolyline(ctx, pts);
  ctx.stroke();
  ctx.restore();

  // Hover outer glow
  if (isHovered) {
    ctx.strokeStyle = 'rgba(240, 180, 76, 0.38)';
    ctx.lineWidth = BELT_WIDTH + 22;
    tracePolyline(ctx, pts);
    ctx.stroke();
  }

  // Outer riveted steel frame
  ctx.strokeStyle = isHovered ? '#314b63' : '#203244';
  ctx.lineWidth = BELT_WIDTH + 12;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Inner conveyor bed
  ctx.strokeStyle = dialVal === 0 ? '#141c24' : '#132333';
  ctx.lineWidth = BELT_WIDTH;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Colored rail edge highlight
  ctx.strokeStyle = dialVal === 0 ? 'rgba(239, 83, 80, 0.45)' : `${speedColor}55`;
  ctx.lineWidth = 2;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Animated conveyor slats & directional chevrons
  const step = 36;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let s = offset; s < belt.length - 10; s += step) {
    if (s < 12) continue;
    const p = sampleBeltPosition(belt, s);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Subtle roller slat bar
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -BELT_WIDTH / 2 + 5);
    ctx.lineTo(0, BELT_WIDTH / 2 - 5);
    ctx.stroke();

    // Directional chevron
    ctx.strokeStyle = dialVal === 0 ? 'rgba(239, 83, 80, 0.35)' : `${speedColor}88`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-6, -9);
    ctx.lineTo(5, 0);
    ctx.lineTo(-6, 9);
    ctx.stroke();
    ctx.restore();
  }

  // Corner turn rollers for multi-segment belts (e.g. Level 3 & Level 5)
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.beginPath();
    ctx.arc(pts[i].x, pts[i].y, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#24384c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#486a8a';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(pts[i].x, pts[i].y, 4, 0, Math.PI * 2);
    ctx.fillStyle = speedColor;
    ctx.fill();
  }

  ctx.restore();
}

function tracePolyline(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
}

function drawEndpoints(ctx, simState, level, pulseTime) {
  const { beltMap, belts } = simState.prepared;
  const mergeTargets = new Map();

  for (const b of belts) {
    if (b.nextBeltId) {
      mergeTargets.set(b.nextBeltId, (mergeTargets.get(b.nextBeltId) || 0) + 1);
    } else {
      // Outflow dock
      const end = b.points[b.points.length - 1];
      const prev = b.points[b.points.length - 2];
      const ang = Math.atan2(end.y - prev.y, end.x - prev.x);
      ctx.save();
      ctx.translate(end.x, end.y);
      ctx.rotate(ang);

      ctx.shadowColor = 'rgba(56, 201, 122, 0.35)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#122b26';
      ctx.strokeStyle = '#38c97a';
      ctx.lineWidth = 2.5;
      roundRect(ctx, -10, -30, 34, 60, 9);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#7bf2b0';
      ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OUT', 7, 0);
      ctx.restore();
    }
  }

  // Merge / handoff junction hubs
  for (const [targetId, count] of mergeTargets.entries()) {
    const tb = beltMap.get(targetId);
    const p = tb.points[0];
    const isMerge = count >= 2;
    const rad = isMerge ? 25 : 19;

    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, rad + 4, 0, Math.PI * 2);
    ctx.fillStyle = isMerge ? 'rgba(240, 180, 76, 0.12)' : 'rgba(79, 195, 247, 0.1)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    ctx.fillStyle = '#172838';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = isMerge ? '#f0b44c' : '#4fc3f7';
    ctx.stroke();

    ctx.fillStyle = '#eaf1f8';
    ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isMerge ? 'MERGE' : 'JOIN', p.x, p.y);
    ctx.restore();
  }

  // Brass spawner hoppers
  for (const sp of level.spawners) {
    const b = beltMap.get(sp.beltId);
    const start = b.points[0];
    const nextTime = sp.times.find((t) => t > simState.time + 1e-9);
    const remaining = sp.times.filter((t) => t > simState.time + 1e-9).length;
    const soon = nextTime !== undefined && nextTime - simState.time < 1.0;

    ctx.save();
    ctx.translate(start.x, start.y);

    if (soon) {
      const glow = 0.3 + 0.25 * Math.sin(pulseTime * 10);
      ctx.fillStyle = `rgba(240, 180, 76, ${glow})`;
      roundRect(ctx, -31, -31, 54, 62, 11);
      ctx.fill();
    }

    ctx.fillStyle = '#192938';
    ctx.strokeStyle = soon ? '#f0b44c' : '#4fc3f7';
    ctx.lineWidth = 2.5;
    roundRect(ctx, -27, -27, 46, 54, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eaf1f8';
    ctx.font = 'bold 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${remaining} left`, -4, -9);

    ctx.fillStyle = nextTime !== undefined ? '#f6c260' : '#6c87a1';
    ctx.font = 'bold 11px "Cascadia Code", Consolas, monospace';
    ctx.fillText(
      nextTime !== undefined ? `${Math.max(0, nextTime - simState.time).toFixed(1)}s` : 'DONE',
      -4,
      8
    );

    // Tiny crate pips along bottom
    const maxDots = Math.min(remaining, 4);
    for (let i = 0; i < maxDots; i++) {
      const dx = -4 + (i - (maxDots - 1) / 2) * 7;
      ctx.fillStyle = '#f0b44c';
      ctx.fillRect(dx - 2, 16, 4, 4);
    }
    ctx.restore();
  }
}

function drawCrate(ctx, crate, pos, isFailed, warning) {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(pos.angle);

  const w = CRATE_LEN - 4;
  const h = 30;

  // Warning / failure halo
  if (isFailed || warning) {
    ctx.fillStyle = isFailed ? 'rgba(239, 83, 80, 0.35)' : 'rgba(240, 180, 76, 0.28)';
    roundRect(ctx, -w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 8);
    ctx.fill();
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  roundRect(ctx, -w / 2 + 2, -h / 2 + 4, w, h, 6);
  ctx.fill();

  // Crate timber gradient
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  if (isFailed) {
    grad.addColorStop(0, '#ff6b68');
    grad.addColorStop(1, '#c93835');
  } else {
    grad.addColorStop(0, '#f0b95b');
    grad.addColorStop(1, '#bd7c24');
  }

  ctx.fillStyle = grad;
  ctx.strokeStyle = isFailed ? '#ffebee' : warning ? '#fff3cd' : '#ffe0a6';
  ctx.lineWidth = 1.8;
  roundRect(ctx, -w / 2, -h / 2, w, h, 6);
  ctx.fill();
  ctx.stroke();

  // Inner recessed panel & metal corner bands
  ctx.strokeStyle = isFailed ? 'rgba(255,255,255,0.35)' : 'rgba(58, 32, 6, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 6, -h / 2 + 3);
  ctx.lineTo(-w / 2 + 6, h / 2 - 3);
  ctx.moveTo(w / 2 - 6, -h / 2 + 3);
  ctx.lineTo(w / 2 - 6, h / 2 - 3);
  ctx.stroke();

  // Stencil ID
  ctx.fillStyle = isFailed ? '#ffffff' : '#1b1104';
  ctx.font = 'bold 11px "Cascadia Code", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`#${crate.id}`, 0, 0.5);

  ctx.restore();
}

function drawGate(ctx, belt, gate, time, openAmt) {
  const pos = sampleBeltPosition(belt, gate.s);
  const gw = getGateWindow(gate, time);
  const color = gw.isOpen ? '#38c97a' : '#ef5350';
  const frac = gw.duration > 0 ? Math.max(0, Math.min(1, gw.remaining / gw.duration)) : 0;

  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(pos.angle);

  // Retracting double gate arms
  const halfSpan = BELT_WIDTH / 2;
  const armLen = halfSpan * (1 - openAmt * 0.92);
  if (armLen > 2) {
    ctx.fillStyle = gw.isOpen ? 'rgba(56, 201, 122, 0.7)' : '#ef5350';
    roundRect(ctx, -4, -halfSpan, 8, armLen, 2);
    ctx.fill();
    roundRect(ctx, -4, halfSpan - armLen, 8, armLen, 2);
    ctx.fill();
  }

  // Open green threshold line
  if (gw.isOpen) {
    ctx.strokeStyle = 'rgba(56, 201, 122, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -halfSpan);
    ctx.lineTo(0, halfSpan);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Hydraulic gate housings on both sides
  for (const side of [-1, 1]) {
    const py = side < 0 ? -halfSpan - 14 : halfSpan;
    ctx.fillStyle = '#1d2d3d';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    roundRect(ctx, -9, py, 18, 14, 4);
    ctx.fill();
    ctx.stroke();

    // Status LED
    ctx.beginPath();
    ctx.arc(0, py + 7, 3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();

  // Elevated timer ring gauge
  const badgeX = pos.x;
  const badgeY = pos.y - 48;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 20, 0, Math.PI * 2);
  ctx.fillStyle = '#101b26';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = 'bold 10px "Cascadia Code", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${gw.remaining.toFixed(1)}s`, badgeX, badgeY);
  ctx.restore();
}

function drawBeltBadge(ctx, belt, dialVal, isHovered) {
  const mid = sampleBeltPosition(belt, belt.length * 0.5);
  const nx = -Math.sin(mid.angle);
  const ny = Math.cos(mid.angle);
  const bx = mid.x + nx * 38;
  const by = mid.y + ny * 38;
  const speedColor = SPEED_COLORS[dialVal];

  const label = `${belt.id} · D${dialVal}`;
  ctx.save();
  ctx.font = 'bold 11px "Cascadia Code", Consolas, monospace';
  const w = ctx.measureText(label).width + 20;

  ctx.fillStyle = isHovered ? 'rgba(27, 44, 61, 0.96)' : 'rgba(13, 22, 32, 0.9)';
  ctx.strokeStyle = isHovered ? '#f0b44c' : speedColor;
  ctx.lineWidth = isHovered ? 2 : 1.5;
  roundRect(ctx, bx - w / 2, by - 11, w, 22, 11);
  ctx.fill();
  ctx.stroke();

  // Status dot
  ctx.beginPath();
  ctx.arc(bx - w / 2 + 9, by, 3, 0, Math.PI * 2);
  ctx.fillStyle = speedColor;
  ctx.fill();

  ctx.fillStyle = '#eaf1f8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 4, by + 0.5);
  ctx.restore();
}

function drawParticles(ctx, particles) {
  ctx.save();
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFailureMarker(ctx, fail, pulseTime) {
  const r = 24 + Math.sin(pulseTime * 8) * 5;
  ctx.save();
  ctx.beginPath();
  ctx.arc(fail.x, fail.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(239, 83, 80, 0.95)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(fail.x, fail.y, r + 9, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(239, 83, 80, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/**
 * Hit-test which belt (if any) was clicked or hovered on the canvas.
 */
export function findBeltAtPoint(simState, x, y) {
  let best = null;
  let bestDist = BELT_WIDTH * 0.8;
  for (const belt of simState.prepared.belts) {
    const pts = belt.points;
    for (let i = 1; i < pts.length; i++) {
      const d = distToSegment(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
      if (d < bestDist) {
        bestDist = d;
        best = belt;
      }
    }
  }
  return best;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
