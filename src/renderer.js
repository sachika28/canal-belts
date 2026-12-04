import {
  CRATE_LEN,
  DIAL_SPEEDS,
  getGateWindow,
  sampleBeltPosition,
} from './sim.js';

export const WORLD_MIN_X = -38;
export const WORLD_MIN_Y = -12;
export const LOGICAL_WIDTH = 1070;
export const LOGICAL_HEIGHT = 590;
const BELT_WIDTH = 60;

const COLOR_BRASS = '#f2b134';
const COLOR_RED = '#e84a4a';
const COLOR_GREEN = '#2ec971';

/**
 * Visual-only animation state (never affects simulation logic).
 */
export function createRenderState() {
  return {
    beltOffsets: new Map(),
    gateOpenAnim: new Map(),
    particles: [],
    ripples: [],
    lastDeliveredCount: 0,
    lastStatus: 'running',
    shakeTime: 0,
    pulseTime: 0,
    hoveredDialIndex: -1,
  };
}

export function advanceRenderState(renderState, simState, dt) {
  renderState.pulseTime += dt;
  if (renderState.shakeTime > 0) {
    renderState.shakeTime = Math.max(0, renderState.shakeTime - dt);
  }

  // Scroll belt slats & rollers at exact belt speed
  if (simState.status === 'running') {
    for (const belt of simState.prepared.belts) {
      const speed = DIAL_SPEEDS[simState.dials[belt.dialIndex]];
      const prev = renderState.beltOffsets.get(belt.id) || 0;
      renderState.beltOffsets.set(belt.id, (prev + speed * dt) % 28);
    }
  }

  // Smoothly animate sluice gate leaves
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

  // Splash & water ripples at exit when a crate delivers
  if (simState.deliveredCount > renderState.lastDeliveredCount) {
    renderState.lastDeliveredCount = simState.deliveredCount;
    for (const belt of simState.prepared.belts) {
      if (belt.nextBeltId === null) {
        const end = belt.points[belt.points.length - 1];
        spawnSplash(renderState, end.x + 12, end.y);
      }
    }
  }

  // Collision screen shake & red sparks
  if (simState.status === 'failed' && renderState.lastStatus !== 'failed' && simState.failReason) {
    renderState.shakeTime = 0.45;
    spawnBurst(renderState, simState.failReason.x, simState.failReason.y, COLOR_RED, 22, 135);
  }
  renderState.lastStatus = simState.status;

  // Update splash droplets & sparks
  const aliveParticles = [];
  for (const p of renderState.particles) {
    p.life -= dt;
    if (p.life > 0) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      aliveParticles.push(p);
    }
  }
  renderState.particles = aliveParticles;

  // Update expanding water ripples
  const aliveRipples = [];
  for (const r of renderState.ripples) {
    r.life -= dt;
    if (r.life > 0) {
      r.radius += r.speed * dt;
      aliveRipples.push(r);
    }
  }
  renderState.ripples = aliveRipples;
}

function spawnSplash(renderState, x, y) {
  renderState.ripples.push(
    { x, y, radius: 10, speed: 68, life: 0.85, maxLife: 0.85 },
    { x, y, radius: 4, speed: 46, life: 1.05, maxLife: 1.05 }
  );
  for (let i = 0; i < 16; i++) {
    const ang = -Math.PI * 0.75 + Math.random() * Math.PI * 1.5;
    const spd = 45 + Math.random() * 85;
    renderState.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
      radius: 2 + Math.random() * 3,
      color: i % 3 === 0 ? '#d8f6f7' : '#58c9c9',
    });
  }
}

function spawnBurst(renderState, x, y, color, count, maxSpeed) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
    const spd = maxSpeed * (0.35 + Math.random() * 0.65);
    renderState.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.5 + Math.random() * 0.35,
      maxLife: 0.85,
      radius: 2.5 + Math.random() * 2.5,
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
    ox: (safeW - LOGICAL_WIDTH * scale) / 2 - WORLD_MIN_X * scale,
    oy: (safeH - LOGICAL_HEIGHT * scale) / 2 - WORLD_MIN_Y * scale,
  };
}

function rectHitsCircle(rx, ry, halfW, halfH, cx, cy, r) {
  const closestX = Math.max(rx - halfW, Math.min(cx, rx + halfW));
  const closestY = Math.max(ry - halfH, Math.min(cy, ry + halfH));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

function getGateBadgePosition(belt, gate, allBelts) {
  const pos = sampleBeltPosition(belt, gate.s);
  const nx = -Math.sin(pos.angle);
  const ny = Math.cos(pos.angle);
  // Test both sides perpendicular to belt, preferring upward side
  const candA = { x: pos.x - nx * 56, y: pos.y - ny * 56 };
  const candB = { x: pos.x + nx * 56, y: pos.y + ny * 56 };
  const candUp = { x: pos.x, y: pos.y - 58 };
  const cands = [candUp, candA, candB];

  let best = candUp;
  let bestScore = -Infinity;
  for (const c of cands) {
    let minD = Infinity;
    for (const ob of allBelts) {
      if (ob.id === belt.id) continue;
      minD = Math.min(minD, distToBelt(ob, c.x, c.y));
    }
    const inBounds =
      c.x > WORLD_MIN_X + 36 &&
      c.x < WORLD_MIN_X + LOGICAL_WIDTH - 36 &&
      c.y > WORLD_MIN_Y + 34 &&
      c.y < WORLD_MIN_Y + LOGICAL_HEIGHT - 34;
    const score = (inBounds ? 1000 : 0) + Math.min(minD, 120) + (c.y < pos.y ? 8 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/**
 * Compute non-overlapping anchor positions next to each belt for its color-matched speed pod.
 */
export function computeBeltControlAnchors(simState, level) {
  const { belts, gatesByBelt } = simState.prepared;
  const occupied = [];

  for (const sp of level.spawners) {
    const b = simState.prepared.beltMap.get(sp.beltId);
    const p = b.points[0];
    occupied.push({ x: p.x - 14, y: p.y, r: 68 });
  }
  for (const b of belts) {
    if (b.nextBeltId) {
      const p = b.points[b.points.length - 1];
      occupied.push({ x: p.x, y: p.y, r: 42 });
    } else {
      const p = b.points[b.points.length - 1];
      occupied.push({ x: p.x + 12, y: p.y, r: 50 });
    }
    const gates = gatesByBelt.get(b.id) || [];
    for (const g of gates) {
      const gp = sampleBeltPosition(b, g.s);
      const bp = getGateBadgePosition(b, g, belts);
      occupied.push({ x: gp.x, y: gp.y, r: 52 });
      occupied.push({ x: bp.x, y: bp.y, r: 34 });
    }
  }

  const placedPods = [];
  const anchors = [];
  const podHalfW = 86;
  const podHalfH = 22;
  const minX = WORLD_MIN_X + podHalfW + 10;
  const maxX = WORLD_MIN_X + LOGICAL_WIDTH - podHalfW - 10;
  const minY = WORLD_MIN_Y + podHalfH + 10;
  const maxY = WORLD_MIN_Y + LOGICAL_HEIGHT - podHalfH - 10;

  level.dials.forEach((dial, dIdx) => {
    const belt = belts.find((b) => b.dialIndex === dIdx);
    if (!belt) return;

    const fracs = [0.5, 0.35, 0.65, 0.2, 0.8, 0.94, 0.06, 1.0];
    const sides = [1, -1];
    const distOuts = [BELT_WIDTH / 2 + 48, BELT_WIDTH / 2 + 72, BELT_WIDTH / 2 + 96];
    let best = null;

    for (const distOut of distOuts) {
      for (const frac of fracs) {
        const p = sampleBeltPosition(belt, belt.length * frac);
        const nx = -Math.sin(p.angle);
        const ny = Math.cos(p.angle);

        for (const side of sides) {
          const cx = p.x + nx * side * distOut;
          const cy = p.y + ny * side * distOut;

          let penalty = 0;
          if (cx < minX || cx > maxX || cy < minY || cy > maxY) {
            penalty += 8000;
          }

          // Sample across the full width of the pod against all belts
          let hitsAnyBelt = false;
          for (const sx of [-podHalfW + 8, -podHalfW * 0.45, 0, podHalfW * 0.45, podHalfW - 8]) {
            for (const sy of [-podHalfH + 4, 0, podHalfH - 4]) {
              for (const ob of belts) {
                const dBelt = distToBelt(ob, cx + sx, cy + sy);
                const clearance = BELT_WIDTH / 2 + 14;
                if (dBelt < clearance) {
                  hitsAnyBelt = true;
                  penalty += (clearance - dBelt) * 55;
                }
              }
            }
          }
          if (hitsAnyBelt) penalty += 2200;

          // Check pod rectangle against all obstacles (spawners, gates, gate timers, merges, exits)
          for (const obs of occupied) {
            if (rectHitsCircle(cx, cy, podHalfW + 6, podHalfH + 6, obs.x, obs.y, obs.r)) {
              const d = Math.hypot(cx - obs.x, cy - obs.y);
              penalty += 4500 - d * 10;
            }
          }

          // Check pod rectangle against already-placed pods
          for (const pod of placedPods) {
            if (
              Math.abs(cx - pod.x) < podHalfW * 2 + 12 &&
              Math.abs(cy - pod.y) < podHalfH * 2 + 12
            ) {
              penalty += 5000;
            }
          }

          // Gentle tie-breakers: stay close to belt midpoint & standard offset
          penalty += Math.abs(frac - 0.5) * 35 + (distOut - (BELT_WIDTH / 2 + 48)) * 3;

          if (!best || penalty < best.penalty) {
            best = { x: cx, y: cy, attachX: p.x, attachY: p.y, penalty };
          }
        }
      }
    }

    const clampedX = Math.max(minX, Math.min(maxX, best.x));
    const clampedY = Math.max(minY, Math.min(maxY, best.y));
    placedPods.push({ x: clampedX, y: clampedY });
    anchors.push({
      dialIndex: dIdx,
      beltId: belt.id,
      x: clampedX,
      y: clampedY,
      attachX: best.attachX,
      attachY: best.attachY,
    });
  });

  return anchors;
}

function distToBelt(belt, px, py) {
  let min = Infinity;
  for (let i = 1; i < belt.points.length; i++) {
    const p0 = belt.points[i - 1];
    const p1 = belt.points[i];
    const d = distToSegment(px, py, p0.x, p0.y, p1.x, p1.y);
    if (d < min) min = d;
  }
  return min;
}

/**
 * Draw the complete canal lockyard frame onto a full-bleed canvas viewport.
 */
export function renderGame(ctx, simState, level, renderState, viewport = {}, podAnchors = []) {
  const cssW = viewport.cssW || LOGICAL_WIDTH;
  const cssH = viewport.cssH || LOGICAL_HEIGHT;
  const dpr = viewport.dpr || 1;
  const { scale, ox, oy } = getViewportTransform(cssW, cssH);

  // Screen shake offset on collision
  let shakeX = 0;
  let shakeY = 0;
  if (renderState.shakeTime > 0) {
    const mag = (renderState.shakeTime / 0.45) * 9;
    shakeX = Math.sin(renderState.pulseTime * 55) * mag;
    shakeY = Math.cos(renderState.pulseTime * 47) * mag * 0.7;
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  drawCanalWaterAndQuay(ctx, cssW, cssH, renderState.pulseTime, shakeX, shakeY);

  ctx.translate(ox + shakeX, oy + shakeY);
  ctx.scale(scale, scale);

  const { belts, gatesByBelt } = simState.prepared;

  // 1. Sandstone/brick canal embankments under every belt
  for (const belt of belts) {
    drawSandstoneBank(ctx, belt);
  }

  // 2. Conveyor belts: rollers, slats, rails, turn rollers
  for (const belt of belts) {
    const dialVal = simState.dials[belt.dialIndex];
    const offset = renderState.beltOffsets.get(belt.id) || 0;
    const isHovered = renderState.hoveredDialIndex === belt.dialIndex;
    drawBelt(ctx, belt, dialVal, offset, isHovered);
  }

  // 3. Angled metal bumper plates at corners, handoffs, merges, and spawners
  drawAngledBumpers(ctx, simState, level);

  // 4. Junction hubs, spawner hoppers, outflow docks, and water splash ripples
  drawEndpoints(ctx, simState, level, renderState);

  // 5. Wooden crates with drop shadows and red danger glow
  for (const crate of simState.crates) {
    const belt = simState.prepared.beltMap.get(crate.beltId);
    const pos = sampleBeltPosition(belt, crate.s);
    const isFailedCrate =
      simState.failReason && simState.failReason.crateIds?.includes(crate.id);
    const dangerGlow = computeCrateDanger(crate, simState);
    drawCrate(ctx, crate, pos, isFailedCrate, dangerGlow, renderState.pulseTime);
  }

  // 6. Sluice gates & timer gauges
  for (const belt of belts) {
    const gates = gatesByBelt.get(belt.id);
    if (!gates) continue;
    for (const gate of gates) {
      const openAmt = renderState.gateOpenAnim.get(gate.id) ?? 1;
      const badgePos = getGateBadgePosition(belt, gate, belts);
      drawSluiceGate(ctx, belt, gate, simState.time, openAmt, badgePos);
    }
  }

  // 7. Subtle brass tether lines from each speed control pod to its belt
  for (const anchor of podAnchors) {
    const dialVal = simState.dials[anchor.dialIndex];
    const color = dialVal === 0 ? COLOR_RED : COLOR_GREEN;
    ctx.save();
    ctx.strokeStyle = renderState.hoveredDialIndex === anchor.dialIndex ? COLOR_BRASS : `${color}88`;
    ctx.lineWidth = renderState.hoveredDialIndex === anchor.dialIndex ? 2.5 : 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(anchor.attachX, anchor.attachY);
    ctx.lineTo(anchor.x, anchor.y);
    ctx.stroke();
    ctx.restore();
  }

  // 8. Splash particles & collision shockwave
  drawParticles(ctx, renderState.particles);
  if (simState.status === 'failed' && simState.failReason) {
    drawFailureMarker(ctx, simState.failReason, renderState.pulseTime);
  }

  ctx.restore();
}

function computeCrateDanger(crate, simState) {
  const { beltMap, gatesByBelt } = simState.prepared;
  const belt = beltMap.get(crate.beltId);
  const speed = DIAL_SPEEDS[simState.dials[belt.dialIndex]];

  // Danger if approaching a closed sluice gate while moving
  const gates = gatesByBelt.get(crate.beltId);
  if (gates && speed > 0) {
    for (const g of gates) {
      const gw = getGateWindow(g, simState.time);
      const dist = g.s - crate.s;
      if (!gw.isOpen && dist > 0 && dist < 110) {
        return true;
      }
    }
  }

  // Danger if about to collide with another crate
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
    if (d < CRATE_LEN + 42) return true;
  }
  return false;
}

function drawCanalWaterAndQuay(ctx, w, h, pulseTime, shakeX, shakeY) {
  // Deep teal canal water gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#062830');
  grad.addColorStop(0.5, '#0c4b56');
  grad.addColorStop(1, '#07313a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Slow drifting teal water ripples
  ctx.save();
  ctx.translate(shakeX * 0.4, shakeY * 0.4);
  for (let row = 0; row < 10; row++) {
    const baseY = ((row + 0.6) / 10) * h;
    ctx.strokeStyle = row % 2 === 0 ? 'rgba(130, 224, 226, 0.08)' : 'rgba(18, 124, 134, 0.14)';
    ctx.lineWidth = row % 2 === 0 ? 1.5 : 2.5;
    ctx.beginPath();
    for (let x = -20; x <= w + 20; x += 28) {
      const wy =
        baseY +
        Math.sin(x * 0.012 + pulseTime * 0.45 + row * 1.1) * 6 +
        Math.cos(x * 0.006 - pulseTime * 0.3 + row) * 3;
      if (x === -20) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  // Subtle sandstone/brick quay banks framing top & bottom edges of the canal basin
  const bankH = 14;
  for (const y of [0, h - bankH]) {
    ctx.fillStyle = '#9c7853';
    ctx.fillRect(0, y, w, bankH);
    ctx.fillStyle = '#c49d72';
    ctx.fillRect(0, y === 0 ? bankH - 3 : y, w, 3);
    ctx.strokeStyle = 'rgba(52, 34, 18, 0.55)';
    ctx.lineWidth = 1;
    for (let bx = 0; bx < w; bx += 44) {
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx, y + bankH);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSandstoneBank(ctx, belt) {
  const pts = belt.points;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Water bank shadow
  ctx.save();
  ctx.translate(0, 6);
  ctx.strokeStyle = 'rgba(2, 18, 22, 0.52)';
  ctx.lineWidth = BELT_WIDTH + 34;
  tracePolyline(ctx, pts);
  ctx.stroke();
  ctx.restore();

  // Outer sandstone masonry bank
  ctx.strokeStyle = '#8e6b48';
  ctx.lineWidth = BELT_WIDTH + 28;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Lighter sandstone coping top
  ctx.strokeStyle = '#bc966c';
  ctx.lineWidth = BELT_WIDTH + 20;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Brick mortar joints along the sandstone bank
  for (let s = 12; s < belt.length - 12; s += 38) {
    const p = sampleBeltPosition(belt, s);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.strokeStyle = 'rgba(66, 44, 24, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -(BELT_WIDTH / 2 + 13));
    ctx.lineTo(0, -(BELT_WIDTH / 2 + 4));
    ctx.moveTo(19, BELT_WIDTH / 2 + 4);
    ctx.lineTo(19, BELT_WIDTH / 2 + 13);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawBelt(ctx, belt, dialVal, offset, isHovered) {
  const pts = belt.points;
  const stateColor = dialVal === 0 ? COLOR_RED : COLOR_GREEN;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Hover brass highlight around bank
  if (isHovered) {
    ctx.strokeStyle = 'rgba(242, 177, 52, 0.45)';
    ctx.lineWidth = BELT_WIDTH + 34;
    tracePolyline(ctx, pts);
    ctx.stroke();
  }

  // Dark steel side rails
  ctx.strokeStyle = '#252f33';
  ctx.lineWidth = BELT_WIDTH + 10;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Recessed roller bed
  ctx.strokeStyle = '#141d20';
  ctx.lineWidth = BELT_WIDTH;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Color-matched rail trim (Red stopped, Green flowing)
  ctx.strokeStyle = dialVal === 0 ? `${COLOR_RED}aa` : `${COLOR_GREEN}99`;
  ctx.lineWidth = 2.5;
  tracePolyline(ctx, pts);
  ctx.stroke();

  // Scrolling rollers & slats
  const step = 28;
  for (let s = offset; s < belt.length - 8; s += step) {
    if (s < 10) continue;
    const p = sampleBeltPosition(belt, s);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Cylindrical steel roller bar
    ctx.fillStyle = '#2b393e';
    ctx.fillRect(-3.5, -BELT_WIDTH / 2 + 4, 7, BELT_WIDTH - 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(-1.5, -BELT_WIDTH / 2 + 4, 2, BELT_WIDTH - 8);

    // Conveyor wooden/iron slat edge
    ctx.fillStyle = dialVal === 0 ? 'rgba(232, 74, 74, 0.25)' : 'rgba(242, 177, 52, 0.22)';
    ctx.fillRect(-1.5, -BELT_WIDTH / 2 + 7, 3, BELT_WIDTH - 14);

    // Directional flow chevron
    ctx.strokeStyle = dialVal === 0 ? 'rgba(232, 74, 74, 0.7)' : 'rgba(46, 201, 113, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-5, -10);
    ctx.lineTo(6, 0);
    ctx.lineTo(-5, 10);
    ctx.stroke();

    ctx.restore();
  }

  // Brass rivets along both side rails
  for (let s = 18; s < belt.length - 14; s += 46) {
    const p = sampleBeltPosition(belt, s);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = COLOR_BRASS;
    for (const ry of [-(BELT_WIDTH / 2 + 3), BELT_WIDTH / 2 + 3]) {
      ctx.beginPath();
      ctx.arc(0, ry, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Large brass-hubbed turn rollers at polyline bends
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.beginPath();
    ctx.arc(pts[i].x, pts[i].y, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#2d373b';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = COLOR_BRASS;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pts[i].x, pts[i].y, 5, 0, Math.PI * 2);
    ctx.fillStyle = stateColor;
    ctx.fill();
  }

  ctx.restore();
}

function drawAngledBumpers(ctx, simState, level) {
  const { belts, beltMap } = simState.prepared;

  // Helper to draw a pair of angled riveted steel deflector plates
  function drawBumperPair(cx, cy, angle, spread, plateLen) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(0, side * spread);
      ctx.rotate(side * -0.48); // Angled inward funnel (~27.5 deg)

      // Steel bumper plate
      ctx.fillStyle = '#4f5d63';
      ctx.strokeStyle = '#9aa8ae';
      ctx.lineWidth = 1.6;
      roundRect(ctx, -plateLen / 2, -4, plateLen, 8, 2);
      ctx.fill();
      ctx.stroke();

      // Brass bolts
      ctx.fillStyle = COLOR_BRASS;
      ctx.beginPath();
      ctx.arc(-plateLen / 2 + 5, 0, 1.8, 0, Math.PI * 2);
      ctx.arc(plateLen / 2 - 5, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Angled bumper plates at spawner exits and merge/handoff entrances
  for (const sp of level.spawners) {
    const b = beltMap.get(sp.beltId);
    const p = sampleBeltPosition(b, 22);
    drawBumperPair(p.x, p.y, p.angle, BELT_WIDTH / 2 + 2, 26);
  }
  for (const b of belts) {
    if (b.nextBeltId) {
      const p = sampleBeltPosition(b, Math.max(0, b.length - 18));
      drawBumperPair(p.x, p.y, p.angle, BELT_WIDTH / 2 + 1, 24);
    }
    // Also angled bumper guards at polyline turns
    for (let i = 1; i < b.points.length - 1; i++) {
      const prev = b.points[i - 1];
      const cur = b.points[i];
      const next = b.points[i + 1];
      const a1 = Math.atan2(cur.y - prev.y, cur.x - prev.x);
      const a2 = Math.atan2(next.y - cur.y, next.x - cur.x);
      const avg = Math.atan2(Math.sin(a1) + Math.sin(a2), Math.cos(a1) + Math.cos(a2));
      drawBumperPair(cur.x, cur.y, avg, BELT_WIDTH / 2 + 4, 24);
    }
  }
}

function tracePolyline(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
}

function drawEndpoints(ctx, simState, level, renderState) {
  const { beltMap, belts } = simState.prepared;
  const mergeTargets = new Map();

  for (const b of belts) {
    if (b.nextBeltId) {
      mergeTargets.set(b.nextBeltId, (mergeTargets.get(b.nextBeltId) || 0) + 1);
    } else {
      // Outflow water dock + splash ripples
      const end = b.points[b.points.length - 1];
      const prev = b.points[b.points.length - 2];
      const ang = Math.atan2(end.y - prev.y, end.x - prev.x);

      for (const rip of renderState.ripples) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, (rip.life / rip.maxLife) * 0.7);
        ctx.strokeStyle = '#9cf2ee';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rip.x, rip.y, rip.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(end.x, end.y);
      ctx.rotate(ang);

      ctx.shadowColor = 'rgba(46, 201, 113, 0.38)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#0e3329';
      ctx.strokeStyle = COLOR_GREEN;
      ctx.lineWidth = 3;
      roundRect(ctx, -10, -34, 50, 68, 10);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#b9f7d2';
      ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OUT', 15, 0);
      ctx.restore();
    }
  }

  // Merge / handoff brass hubs
  for (const [targetId, count] of mergeTargets.entries()) {
    const tb = beltMap.get(targetId);
    const p = tb.points[0];
    const isMerge = count >= 2;
    const rad = isMerge ? 32 : 24;

    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    ctx.fillStyle = '#25211c';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = COLOR_BRASS;
    ctx.stroke();

    // Inner brass ring
    ctx.beginPath();
    ctx.arc(p.x, p.y, rad - 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(242, 177, 52, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#f5efe6';
    ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isMerge ? 'MERGE' : 'JOIN', p.x, p.y);
    ctx.restore();
  }

  // Spacious sandstone + brass spawner hoppers (never clipped)
  for (const sp of level.spawners) {
    const b = beltMap.get(sp.beltId);
    const start = b.points[0];
    const nextTime = sp.times.find((t) => t > simState.time + 1e-9);
    const remaining = sp.times.filter((t) => t > simState.time + 1e-9).length;
    const soon = nextTime !== undefined && nextTime - simState.time < 1.0;
    const countdownText =
      nextTime !== undefined ? `next in ${Math.max(0, nextTime - simState.time).toFixed(1)}s` : 'DONE';

    ctx.save();
    ctx.translate(start.x - 14, start.y);

    ctx.font = 'bold 14px "Cascadia Code", Consolas, monospace';
    const cardW = Math.max(118, Math.ceil(ctx.measureText(countdownText).width) + 22);
    const halfW = cardW / 2;

    if (soon) {
      const glow = 0.28 + 0.22 * Math.sin(renderState.pulseTime * 10);
      ctx.fillStyle = `rgba(242, 177, 52, ${glow})`;
      roundRect(ctx, -halfW - 5, -37, cardW + 10, 74, 13);
      ctx.fill();
    }

    ctx.fillStyle = '#292017';
    ctx.strokeStyle = COLOR_BRASS;
    ctx.lineWidth = 2.8;
    roundRect(ctx, -halfW, -32, cardW, 64, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f5efe6';
    ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${remaining} left`, 0, -13);

    ctx.fillStyle = COLOR_BRASS;
    ctx.font = 'bold 14px "Cascadia Code", Consolas, monospace';
    ctx.fillText(countdownText, 0, 7);

    // Crate queue pips
    const maxDots = Math.min(remaining, 4);
    for (let i = 0; i < maxDots; i++) {
      const dx = (i - (maxDots - 1) / 2) * 9;
      ctx.fillStyle = COLOR_BRASS;
      ctx.fillRect(dx - 2.5, 20, 5, 5);
    }
    ctx.restore();
  }
}

function drawCrate(ctx, crate, pos, isFailed, dangerGlow, pulseTime) {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(pos.angle);

  const w = CRATE_LEN - 2;
  const h = 36;

  // Red danger glow when about to collide or hitting closed sluice
  if (isFailed || dangerGlow) {
    const pulse = isFailed ? 0.65 : 0.4 + 0.25 * Math.sin(pulseTime * 14);
    ctx.shadowColor = COLOR_RED;
    ctx.shadowBlur = 18;
    ctx.fillStyle = `rgba(232, 74, 74, ${pulse})`;
    roundRect(ctx, -w / 2 - 6, -h / 2 - 6, w + 12, h + 12, 9);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Drop shadow on belt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  roundRect(ctx, -w / 2 + 3, -h / 2 + 5, w, h, 6);
  ctx.fill();

  // Wooden plank gradient
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  if (isFailed) {
    grad.addColorStop(0, '#e85d5d');
    grad.addColorStop(1, '#a92727');
  } else {
    grad.addColorStop(0, '#cc8c45');
    grad.addColorStop(1, '#8c561e');
  }

  ctx.fillStyle = grad;
  ctx.strokeStyle = isFailed || dangerGlow ? COLOR_RED : COLOR_BRASS;
  ctx.lineWidth = isFailed || dangerGlow ? 2.6 : 2;
  roundRect(ctx, -w / 2, -h / 2, w, h, 6);
  ctx.fill();
  ctx.stroke();

  // Wooden slats & diagonal brace
  ctx.strokeStyle = 'rgba(54, 29, 6, 0.48)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 7, -h / 2 + 4);
  ctx.lineTo(-w / 2 + 7, h / 2 - 4);
  ctx.moveTo(w / 2 - 7, -h / 2 + 4);
  ctx.lineTo(w / 2 - 7, h / 2 - 4);
  ctx.moveTo(-w / 2 + 7, -h / 2 + 4);
  ctx.lineTo(w / 2 - 7, h / 2 - 4);
  ctx.stroke();

  // Stencil crate number (>= 14px)
  ctx.fillStyle = isFailed ? '#ffffff' : '#fff5e4';
  ctx.font = 'bold 14px "Cascadia Code", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${crate.id}`, 0, 1);

  ctx.restore();
}

function drawSluiceGate(ctx, belt, gate, time, openAmt, badgePos) {
  const pos = sampleBeltPosition(belt, gate.s);
  const gw = getGateWindow(gate, time);
  const color = gw.isOpen ? COLOR_GREEN : COLOR_RED;
  const frac = gw.duration > 0 ? Math.max(0, Math.min(1, gw.remaining / gw.duration)) : 0;

  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(pos.angle);

  const halfSpan = BELT_WIDTH / 2 + 4;

  // Sluice gate sliding ribbed leaves
  const leafLen = halfSpan * (1 - openAmt * 0.9);
  if (leafLen > 2) {
    for (const side of [-1, 1]) {
      const yStart = side < 0 ? -halfSpan : halfSpan - leafLen;
      ctx.fillStyle = gw.isOpen ? '#245238' : '#7a2525';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      roundRect(ctx, -6, yStart, 12, leafLen, 2);
      ctx.fill();
      ctx.stroke();

      // Ribbed sluice bars
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-3, yStart + 3);
      ctx.lineTo(-3, yStart + leafLen - 3);
      ctx.moveTo(3, yStart + 3);
      ctx.lineTo(3, yStart + leafLen - 3);
      ctx.stroke();
    }
  }

  // Open sluice green guide threshold
  if (gw.isOpen) {
    ctx.strokeStyle = `${COLOR_GREEN}77`;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -halfSpan + 4);
    ctx.lineTo(0, halfSpan - 4);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Heavy sandstone & brass sluice piers on both canal banks
  for (const side of [-1, 1]) {
    const py = side < 0 ? -halfSpan - 18 : halfSpan;
    ctx.fillStyle = '#473626';
    ctx.strokeStyle = COLOR_BRASS;
    ctx.lineWidth = 2;
    roundRect(ctx, -11, py, 22, 18, 4);
    ctx.fill();
    ctx.stroke();

    // Signal lamp
    ctx.beginPath();
    ctx.arc(0, py + 9, 4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Overhead brass sluice winch crossbar
  ctx.strokeStyle = 'rgba(242, 177, 52, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -halfSpan - 18);
  ctx.lineTo(0, halfSpan + 18);
  ctx.stroke();
  ctx.restore();

  // Sluice countdown gauge (>= 14px text)
  const badgeX = badgePos ? badgePos.x : pos.x;
  const badgeY = badgePos ? badgePos.y : pos.y - 54;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 24, 0, Math.PI * 2);
  ctx.fillStyle = '#1b1611';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(242, 177, 52, 0.25)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = 'bold 14px "Cascadia Code", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${gw.remaining.toFixed(1)}`, badgeX, badgeY);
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
  const r = 28 + Math.sin(pulseTime * 8) * 5;
  ctx.save();
  ctx.beginPath();
  ctx.arc(fail.x, fail.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = COLOR_RED;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(fail.x, fail.y, r + 10, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(232, 74, 74, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/**
 * Hit-test which belt (if any) was clicked or hovered on the canvas.
 */
export function findBeltAtPoint(simState, x, y) {
  let best = null;
  let bestDist = BELT_WIDTH * 0.75;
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
