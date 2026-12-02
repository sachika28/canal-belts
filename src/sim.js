/**
 * Shared simulation engine for Canal Belts.
 * Used identically by the browser game and the headless build verifier.
 */

export const DT = 1 / 60;
export const CRATE_LEN = 42;
export const SPAWN_S = CRATE_LEN / 2; // 21: back edge sits at s = 0
export const DIAL_SPEEDS = [0, 15, 60, 120]; // units/sec for dial positions 0..3
export const DIAL_LABELS = ['0 · Stop', '1 · Creep', '2 · Cruise', '3 · Swift'];
export const MAX_SIM_SECONDS = 120;

/**
 * Compute total Euclidean length of a polyline belt.
 */
export function computePolylineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    total += Math.hypot(dx, dy);
  }
  return total;
}

/**
 * Sample (x, y, angle) at distance s along a belt polyline.
 */
export function sampleBeltPosition(belt, s) {
  const pts = belt.points;
  const clamped = Math.max(0, Math.min(s, belt.length));
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    if (acc + segLen >= clamped || i === pts.length - 1) {
      const t = segLen > 0 ? Math.max(0, Math.min(1, (clamped - acc) / segLen)) : 0;
      return {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
        angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
      };
    }
    acc += segLen;
  }
  return { x: pts[0].x, y: pts[0].y, angle: 0 };
}

/**
 * Return gate status and current phase window [wStart, wEnd] at time t.
 */
export function getGateWindow(gate, t) {
  const period = gate.openDuration + gate.closedDuration;
  const shifted = t + gate.phaseOffset;
  const cycleIndex = Math.floor(shifted / period);
  const cycleStart = cycleIndex * period - gate.phaseOffset;
  const cyclePos = t - cycleStart;

  if (cyclePos < gate.openDuration) {
    return {
      isOpen: true,
      wStart: cycleStart,
      wEnd: cycleStart + gate.openDuration,
      remaining: cycleStart + gate.openDuration - t,
      duration: gate.openDuration,
    };
  }
  return {
    isOpen: false,
    wStart: cycleStart + gate.openDuration,
    wEnd: cycleStart + period,
    remaining: cycleStart + period - t,
    duration: gate.closedDuration,
  };
}

/**
 * Prepare normalized belt lookup & flattened spawn schedule for a level.
 */
export function prepareLevel(level) {
  const dialIndexById = new Map();
  level.dials.forEach((d, idx) => dialIndexById.set(d.id, idx));

  const belts = level.belts.map((b) => ({
    ...b,
    length: computePolylineLength(b.points),
    dialIndex: dialIndexById.get(b.dialId),
  }));

  const beltMap = new Map();
  belts.forEach((b) => beltMap.set(b.id, b));

  const gatesByBelt = new Map();
  for (const g of level.gates || []) {
    if (!gatesByBelt.has(g.beltId)) gatesByBelt.set(g.beltId, []);
    gatesByBelt.get(g.beltId).push(g);
  }

  const spawns = [];
  for (const sp of level.spawners) {
    for (const t of sp.times) {
      spawns.push({ beltId: sp.beltId, time: t });
    }
  }
  spawns.sort((a, b) => a.time - b.time);

  return { belts, beltMap, gatesByBelt, spawns };
}

/**
 * Create a fresh deterministic simulation state for a level.
 */
export function createSimState(level) {
  const prepared = prepareLevel(level);
  return {
    levelId: level.id,
    prepared,
    tick: 0,
    time: 0,
    dials: level.dials.map((d) => d.initial),
    crates: [],
    nextCrateId: 1,
    spawnCursor: 0,
    totalCrates: prepared.spawns.length,
    deliveredCount: 0,
    status: 'running', // 'running' | 'won' | 'failed'
    failReason: null,
    minCrateSlack: Infinity,
    minGateSlack: Infinity,
    gateEntries: new Map(), // `${crateId}:${gateId}` -> { entryTime, wStart }
  };
}

/**
 * Set a dial value (0..3) in the running simulation.
 */
export function setDial(state, dialIndex, value) {
  if (dialIndex < 0 || dialIndex >= state.dials.length) return;
  const clamped = Math.max(0, Math.min(DIAL_SPEEDS.length - 1, Math.round(value)));
  state.dials[dialIndex] = clamped;
}

/**
 * Compute path distance between two active crates if they are on the same belt,
 * adjacent handoff belts, or sibling belts sharing a merge target.
 */
function pairDistance(c1, c2, beltMap) {
  if (c1.beltId === c2.beltId) {
    return Math.abs(c1.s - c2.s);
  }
  const b1 = beltMap.get(c1.beltId);
  const b2 = beltMap.get(c2.beltId);
  if (b1.nextBeltId === b2.id) {
    return (b1.length - c1.s) + c2.s;
  }
  if (b2.nextBeltId === b1.id) {
    return (b2.length - c2.s) + c1.s;
  }
  if (b1.nextBeltId !== null && b1.nextBeltId === b2.nextBeltId) {
    return (b1.length - c1.s) + (b2.length - c2.s);
  }
  return Infinity;
}

/**
 * Advance simulation by exactly one fixed DT tick.
 */
export function stepSim(state) {
  if (state.status !== 'running') return state;

  const { beltMap, gatesByBelt, spawns } = state.prepared;
  state.tick += 1;
  state.time = state.tick * DT;

  // 1. Spawners
  while (
    state.spawnCursor < spawns.length &&
    spawns[state.spawnCursor].time <= state.time + 1e-9
  ) {
    const sp = spawns[state.spawnCursor];
    state.spawnCursor += 1;
    const belt = beltMap.get(sp.beltId);

    // Check if spawner entrance is already blocked
    const jamCrate = state.crates.find(
      (c) => c.beltId === sp.beltId && Math.abs(c.s - SPAWN_S) < CRATE_LEN
    );

    const newCrate = {
      id: state.nextCrateId++,
      beltId: sp.beltId,
      s: SPAWN_S,
    };
    state.crates.push(newCrate);

    if (jamCrate) {
      const pos = sampleBeltPosition(belt, SPAWN_S);
      state.status = 'failed';
      state.failReason = {
        type: 'SPAWNER_JAM',
        message: `Crates piled up at ${belt.label || belt.id} spawner!`,
        x: pos.x,
        y: pos.y,
        crateIds: [jamCrate.id, newCrate.id],
      };
      return state;
    }
  }

  // 2. Move crates along belts & handoffs
  const surviving = [];
  for (const crate of state.crates) {
    let belt = beltMap.get(crate.beltId);
    let speed = DIAL_SPEEDS[state.dials[belt.dialIndex]];
    crate.s += speed * DT;

    let delivered = false;
    while (crate.s >= belt.length) {
      if (belt.nextBeltId === null) {
        delivered = true;
        state.deliveredCount += 1;
        break;
      }
      const overflow = crate.s - belt.length;
      const fracTime = speed > 0 ? overflow / speed : 0;
      belt = beltMap.get(belt.nextBeltId);
      crate.beltId = belt.id;
      speed = DIAL_SPEEDS[state.dials[belt.dialIndex]];
      crate.s = fracTime * speed;
    }

    if (!delivered) {
      surviving.push(crate);
    }
  }
  state.crates = surviving;

  // 3. Gate collisions & gate passage slack
  for (const crate of state.crates) {
    const gates = gatesByBelt.get(crate.beltId);
    if (!gates) continue;
    for (const gate of gates) {
      const inZone = Math.abs(crate.s - gate.s) < CRATE_LEN / 2;
      const key = `${crate.id}:${gate.id}`;
      const gw = getGateWindow(gate, state.time);

      if (inZone) {
        if (!gw.isOpen) {
          const belt = beltMap.get(crate.beltId);
          const pos = sampleBeltPosition(belt, gate.s);
          state.status = 'failed';
          state.failReason = {
            type: 'GATE_COLLISION',
            message: `Crate struck closed gate on ${belt.label || belt.id}!`,
            x: pos.x,
            y: pos.y,
            crateIds: [crate.id],
          };
          return state;
        }
        let rec = state.gateEntries.get(key);
        if (!rec) {
          rec = { entryTime: state.time, wStart: gw.wStart };
          state.gateEntries.set(key, rec);
        }
        const entrySlack = rec.entryTime - rec.wStart;
        const exitSlack = gw.wEnd - state.time;
        state.minGateSlack = Math.min(state.minGateSlack, entrySlack, exitSlack);
      } else {
        state.gateEntries.delete(key);
      }
    }
  }

  // 4. Crate-to-crate collisions & separation slack
  const n = state.crates.length;
  for (let i = 0; i < n; i++) {
    const c1 = state.crates[i];
    const b1 = beltMap.get(c1.beltId);
    const v1 = DIAL_SPEEDS[state.dials[b1.dialIndex]];
    for (let j = i + 1; j < n; j++) {
      const c2 = state.crates[j];
      const d = pairDistance(c1, c2, beltMap);
      if (d === Infinity) continue;
      if (d < CRATE_LEN) {
        const p1 = sampleBeltPosition(b1, c1.s);
        const b2 = beltMap.get(c2.beltId);
        const p2 = sampleBeltPosition(b2, c2.s);
        state.status = 'failed';
        state.failReason = {
          type: 'CRATE_COLLISION',
          message:
            b1.id === b2.id
              ? `Crates bunched up and collided on ${b1.label || b1.id}!`
              : b1.nextBeltId === b2.id || b2.nextBeltId === b1.id
              ? `Crates bunched up at the handoff!`
              : `Crates collided at the merge!`,
          x: (p1.x + p2.x) / 2,
          y: (p1.y + p2.y) / 2,
          crateIds: [c1.id, c2.id],
        };
        return state;
      }
      const gap = d - CRATE_LEN;
      const b2 = beltMap.get(c2.beltId);
      const v2 = DIAL_SPEEDS[state.dials[b2.dialIndex]];
      const slack = gap / Math.max(v1, v2, 15);
      state.minCrateSlack = Math.min(state.minCrateSlack, slack);
    }
  }

  // 5. Win check
  if (state.deliveredCount === state.totalCrates && state.spawnCursor === spawns.length) {
    state.status = 'won';
  }

  return state;
}

/**
 * Run a headless simulation for a dial schedule:
 * schedule = [{ time: number, dials: number[] }, ...] sorted by time ascending.
 */
export function runHeadless(level, schedule, maxSeconds = MAX_SIM_SECONDS) {
  const state = createSimState(level);
  const maxTicks = Math.round(maxSeconds / DT);
  let schedIdx = 0;

  while (state.status === 'running' && state.tick < maxTicks) {
    while (schedIdx < schedule.length && schedule[schedIdx].time <= state.time + 1e-9) {
      const ev = schedule[schedIdx++];
      for (let i = 0; i < ev.dials.length; i++) {
        setDial(state, i, ev.dials[i]);
      }
    }
    stepSim(state);
  }

  const minSlack = Math.min(state.minCrateSlack, state.minGateSlack);
  return {
    status: state.status,
    time: state.time,
    deliveredCount: state.deliveredCount,
    totalCrates: state.totalCrates,
    failReason: state.failReason,
    minCrateSlack: state.minCrateSlack,
    minGateSlack: state.minGateSlack,
    minSlack,
  };
}
