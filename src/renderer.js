import {
  CRATE_LEN,
  DIAL_SPEEDS,
  getGateWindow,
  sampleBeltPosition,
} from './sim.js';

const BELT_WIDTH = 44;

/**
 * Compute cumulative chevron phase offsets per belt for smooth visual scrolling.
 */
export function createRenderState() {
  return {
    beltOffsets: new Map(),
    pulseTime: 0,
  };
}

export function advanceRenderState(renderState, simState, dt) {
  renderState.pulseTime += dt;
  if (simState.status !== 'running') return;
  for (const belt of simState.prepared.belts) {
    const speed = DIAL_SPEEDS[simState.dials[belt.dialIndex]];
    const prev = renderState.beltOffsets.get(belt.id) || 0;
    renderState.beltOffsets.set(belt.id, (prev + speed * dt) % 36);
  }
}

/**
 * Draw the entire simulation frame onto a 1000x560 canvas.
 */
export function renderGame(ctx, simState, level, renderState) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);

  // Subtle blueprint grid
  drawBackdrop(ctx, width, height);

  const { belts, gatesByBelt } = simState.prepared;

  // 1. Draw belt rails & animated tracks
  for (const belt of belts) {
    const dialVal = simState.dials[belt.dialIndex];
    const speed = DIAL_SPEEDS[dialVal];
    const offset = renderState.beltOffsets.get(belt.id) || 0;
    drawBelt(ctx, belt, dialVal, speed, offset);
  }

  // 2. Draw junctions, spawners, and exit docks
  drawEndpoints(ctx, simState, level);

  // 3. Draw crates
  for (const crate of simState.crates) {
    const belt = simState.prepared.beltMap.get(crate.beltId);
    const pos = sampleBeltPosition(belt, crate.s);
    const isFailedCrate =
      simState.failReason && simState.failReason.crateIds?.includes(crate.id);
    drawCrate(ctx, crate, pos, isFailedCrate);
  }

  // 4. Draw floodgates (drawn over belt & crates so lock arms read clearly)
  for (const belt of belts) {
    const gates = gatesByBelt.get(belt.id);
    if (!gates) continue;
    for (const gate of gates) {
      drawGate(ctx, belt, gate, simState.time);
    }
  }

  // 5. Draw belt badges (label + speed)
  for (const belt of belts) {
    const dialVal = simState.dials[belt.dialIndex];
    drawBeltBadge(ctx, belt, dialVal);
  }

  // 6. Failure burst marker
  if (simState.status === 'failed' && simState.failReason) {
    drawFailureMarker(ctx, simState.failReason, renderState.pulseTime);
  }
}

function drawBackdrop(ctx, w, h) {
  ctx.fillStyle = '#0d1722';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(79, 195, 247, 0.05)';
  ctx.lineWidth = 1;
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
}

function drawBelt(ctx, belt, dialVal, speed, offset) {
  const pts = belt.points;

  // Outer casing
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = '#1f3142';
  ctx.lineWidth = BELT_WIDTH + 10;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();

  // Inner belt surface
  ctx.strokeStyle = dialVal === 0 ? '#18212b' : '#162636';
  ctx.lineWidth = BELT_WIDTH;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();

  // Subtle rail edge lines
  ctx.strokeStyle = dialVal === 0 ? 'rgba(239, 83, 80, 0.35)' : 'rgba(79, 195, 247, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Animated flow chevrons along polyline
  const step = 36;
  const chevronColor =
    speed === 0
      ? 'rgba(239, 83, 80, 0.28)'
      : speed === 15
      ? 'rgba(240, 180, 76, 0.35)'
      : speed === 60
      ? 'rgba(79, 195, 247, 0.45)'
      : 'rgba(56, 201, 122, 0.55)';

  ctx.save();
  ctx.strokeStyle = chevronColor;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let s = offset; s < belt.length - 12; s += step) {
    if (s < 14) continue;
    const p = sampleBeltPosition(belt, s);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.beginPath();
    ctx.moveTo(-6, -9);
    ctx.lineTo(4, 0);
    ctx.lineTo(-6, 9);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawEndpoints(ctx, simState, level) {
  const { beltMap, belts } = simState.prepared;
  const mergeTargets = new Map();

  for (const b of belts) {
    if (b.nextBeltId) {
      mergeTargets.set(b.nextBeltId, (mergeTargets.get(b.nextBeltId) || 0) + 1);
    } else {
      // Exit dock
      const end = b.points[b.points.length - 1];
      const prev = b.points[b.points.length - 2];
      const ang = Math.atan2(end.y - prev.y, end.x - prev.x);
      ctx.save();
      ctx.translate(end.x, end.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#152b3b';
      ctx.strokeStyle = '#38c97a';
      ctx.lineWidth = 2.5;
      roundRect(ctx, -10, -28, 32, 56, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38c97a';
      ctx.font = 'bold 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OUT', 6, 0);
      ctx.restore();
    }
  }

  // Merge / handoff hubs
  for (const [targetId, count] of mergeTargets.entries()) {
    const tb = beltMap.get(targetId);
    const p = tb.points[0];
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, count >= 2 ? 24 : 18, 0, Math.PI * 2);
    ctx.fillStyle = '#1d2f40';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = count >= 2 ? '#f0b44c' : '#4fc3f7';
    ctx.stroke();

    ctx.fillStyle = '#e6eef5';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(count >= 2 ? 'MERGE' : 'JOIN', p.x, p.y);
    ctx.restore();
  }

  // Spawners
  for (const sp of level.spawners) {
    const b = beltMap.get(sp.beltId);
    const start = b.points[0];
    const nextTime = sp.times.find((t) => t > simState.time + 1e-9);
    const remaining = sp.times.filter((t) => t > simState.time + 1e-9).length;

    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.fillStyle = '#1c2b3a';
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 2.5;
    roundRect(ctx, -26, -26, 44, 52, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e6eef5';
    ctx.font = 'bold 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${remaining} left`, -4, -6);

    ctx.fillStyle = nextTime !== undefined ? '#f0b44c' : '#8fa6bc';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(
      nextTime !== undefined ? `${Math.max(0, nextTime - simState.time).toFixed(1)}s` : 'DONE',
      -4,
      10
    );
    ctx.restore();
  }
}

function drawCrate(ctx, crate, pos, isFailed) {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(pos.angle);

  const w = CRATE_LEN - 4;
  const h = 28;

  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  roundRect(ctx, -w / 2 + 2, -h / 2 + 3, w, h, 5);
  ctx.fill();

  // Crate body
  ctx.fillStyle = isFailed ? '#ef5350' : '#d89b42';
  ctx.strokeStyle = isFailed ? '#ffebee' : '#ffd28a';
  ctx.lineWidth = 2;
  roundRect(ctx, -w / 2, -h / 2, w, h, 5);
  ctx.fill();
  ctx.stroke();

  // Inner wood slats
  ctx.strokeStyle = isFailed ? 'rgba(255,255,255,0.4)' : 'rgba(65, 38, 8, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 6, -h / 2 + 3);
  ctx.lineTo(-w / 2 + 6, h / 2 - 3);
  ctx.moveTo(w / 2 - 6, -h / 2 + 3);
  ctx.lineTo(w / 2 - 6, h / 2 - 3);
  ctx.stroke();

  // Crate number
  ctx.fillStyle = isFailed ? '#ffffff' : '#1b1205';
  ctx.font = 'bold 11px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`#${crate.id}`, 0, 0);

  ctx.restore();
}

function drawGate(ctx, belt, gate, time) {
  const pos = sampleBeltPosition(belt, gate.s);
  const gw = getGateWindow(gate, time);
  const color = gw.isOpen ? '#38c97a' : '#ef5350';
  const frac = gw.duration > 0 ? Math.max(0, Math.min(1, gw.remaining / gw.duration)) : 0;

  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(pos.angle);

  // Gate posts
  ctx.fillStyle = '#243647';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  roundRect(ctx, -8, -BELT_WIDTH / 2 - 12, 16, 12, 3);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, -8, BELT_WIDTH / 2, 16, 12, 3);
  ctx.fill();
  ctx.stroke();

  // Gate bar
  if (!gw.isOpen) {
    ctx.fillStyle = 'rgba(239, 83, 80, 0.88)';
    roundRect(ctx, -4, -BELT_WIDTH / 2, 8, BELT_WIDTH, 3);
    ctx.fill();
  } else {
    // Open indicator dashes
    ctx.strokeStyle = 'rgba(56, 201, 122, 0.55)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -BELT_WIDTH / 2);
    ctx.lineTo(0, BELT_WIDTH / 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // Upright timer ring above gate
  const badgeX = pos.x;
  const badgeY = pos.y - 44;
  ctx.save();
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#121d28';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();

  // Arc countdown
  ctx.beginPath();
  ctx.arc(
    badgeX,
    badgeY,
    17,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * frac
  );
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = 'bold 10px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${gw.remaining.toFixed(1)}s`, badgeX, badgeY);
  ctx.restore();
}

function drawBeltBadge(ctx, belt, dialVal) {
  const mid = sampleBeltPosition(belt, belt.length * 0.5);
  // Offset perpendicular to belt angle
  const nx = -Math.sin(mid.angle);
  const ny = Math.cos(mid.angle);
  const bx = mid.x + nx * 36;
  const by = mid.y + ny * 36;

  const label = `${belt.id} · D${dialVal}`;
  ctx.save();
  ctx.font = 'bold 11px Inter, sans-serif';
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = 'rgba(16, 26, 36, 0.9)';
  ctx.strokeStyle = dialVal === 0 ? '#ef5350' : '#f0b44c';
  ctx.lineWidth = 1.5;
  roundRect(ctx, bx - w / 2, by - 11, w, 22, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e6eef5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx, by);
  ctx.restore();
}

function drawFailureMarker(ctx, fail, pulseTime) {
  const r = 24 + Math.sin(pulseTime * 7) * 5;
  ctx.save();
  ctx.beginPath();
  ctx.arc(fail.x, fail.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(239, 83, 80, 0.9)';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();
}

/**
 * Hit-test which belt (if any) was clicked on the canvas.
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
