import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS } from '../src/levels.js';
import {
  DT,
  DIAL_SPEEDS,
  MAX_SIM_SECONDS,
  createSimState,
  setDial,
  stepSim,
  runHeadless,
  prepareLevel,
} from '../src/sim.js';

const EXPECTED_SPECS = [
  { id: 1, name: 'Calm channel', dials: 1, crates: 3, gates: 0, merges: 0, initialZero: true },
  { id: 2, name: 'Catch-up', dials: 2, crates: 4, gates: 0, merges: 0 },
  { id: 3, name: 'Confluence', dials: 3, crates: 6, gates: 0, merges: 1 },
  { id: 4, name: 'First gate', dials: 1, crates: 4, gates: 1, merges: 0 },
  { id: 5, name: 'Silted floodgates', dials: 3, crates: 5, gates: 2, merges: 0 },
  { id: 6, name: 'Three rivers', dials: 4, crates: 6, gates: 0, merges: 1 },
  { id: 7, name: 'Merge then gate', dials: 3, crates: 6, gates: 1, merges: 1 },
  { id: 8, name: 'Staggered feeders', dials: 4, crates: 8, gates: 1, merges: 1 },
  { id: 9, name: 'Double merge', dials: 5, crates: 8, gates: 1, merges: 2 },
  { id: 10, name: 'Braided delta', dials: 5, crates: 12, gates: 2, merges: 2 },
];

function countMerges(level) {
  const incoming = new Map();
  for (const b of level.belts) {
    if (b.nextBeltId) {
      incoming.set(b.nextBeltId, (incoming.get(b.nextBeltId) || 0) + 1);
    }
  }
  let merges = 0;
  for (const count of incoming.values()) {
    if (count >= 2) merges += 1;
  }
  return merges;
}

function validateStructure() {
  if (LEVELS.length !== 10) {
    throw new Error(`Expected exactly 10 levels, found ${LEVELS.length}`);
  }
  for (let i = 0; i < EXPECTED_SPECS.length; i++) {
    const exp = EXPECTED_SPECS[i];
    const lvl = LEVELS[i];
    const prep = prepareLevel(lvl);
    const crates = prep.spawns.length;
    const gates = (lvl.gates || []).length;
    const merges = countMerges(lvl);

    if (lvl.id !== exp.id || lvl.name !== exp.name) {
      throw new Error(`Level ${i + 1} mismatch: got id=${lvl.id} name="${lvl.name}"`);
    }
    if (lvl.dials.length !== exp.dials) {
      throw new Error(`Level ${lvl.id} (${lvl.name}) expected ${exp.dials} dials, got ${lvl.dials.length}`);
    }
    if (crates !== exp.crates) {
      throw new Error(`Level ${lvl.id} (${lvl.name}) expected ${exp.crates} crates, got ${crates}`);
    }
    if (gates !== exp.gates) {
      throw new Error(`Level ${lvl.id} (${lvl.name}) expected ${exp.gates} gates, got ${gates}`);
    }
    if (merges !== exp.merges) {
      throw new Error(`Level ${lvl.id} (${lvl.name}) expected ${exp.merges} merges, got ${merges}`);
    }
    if (exp.initialZero && lvl.dials[0].initial !== 0) {
      throw new Error(`Level 1 dial must start at 0`);
    }
    if ('dialSpeeds' in lvl || 'speeds' in lvl) {
      throw new Error(`Level ${lvl.id} must not override global belt speeds`);
    }
  }
}

function generateSpeedCombinations(numDials, values = [1, 2, 3]) {
  const results = [];
  const cur = new Array(numDials);
  function rec(idx) {
    if (idx === numDials) {
      results.push([...cur]);
      return;
    }
    for (const v of values) {
      cur[idx] = v;
      rec(idx + 1);
    }
  }
  rec(0);
  return results;
}

/**
 * Conflict-driven repair solver:
 * Simulate a schedule; if it fails at t_fail, identify the involved belt(s)/dial(s)
 * and try slowing/pausing/speeding one involved dial shortly before t_fail, then restoring.
 */
function repairSchedule(level, baseDials, maxDepth = 8) {
  const prep = prepareLevel(level);
  const visited = new Set();
  const MAX_EXPANSIONS = 250;

  function encode(sched) {
    return sched.map((e) => `${e.time.toFixed(2)}:${e.dials.join('')}`).join('|');
  }

  function normalizeSchedule(sched) {
    // Sort by time, merge identical timestamps, drop redundant consecutive identical dials
    const sorted = [...sched].sort((a, b) => a.time - b.time);
    const merged = [];
    for (const ev of sorted) {
      const t = Math.max(0, Number(ev.time.toFixed(2)));
      if (merged.length > 0 && Math.abs(merged[merged.length - 1].time - t) < 1e-6) {
        merged[merged.length - 1].dials = [...ev.dials];
      } else {
        merged.push({ time: t, dials: [...ev.dials] });
      }
    }
    const clean = [];
    for (const ev of merged) {
      if (
        clean.length === 0 ||
        clean[clean.length - 1].dials.some((v, idx) => v !== ev.dials[idx])
      ) {
        clean.push(ev);
      }
    }
    return clean;
  }

  function dialsAt(sched, t) {
    let cur = level.dials.map((d) => d.initial);
    for (const ev of sched) {
      if (ev.time <= t + 1e-9) cur = ev.dials;
      else break;
    }
    return [...cur];
  }

  // Best-first search over conflict repairs ordered by progress
  const initSched = [{ time: 0.5, dials: [...baseDials] }];
  const initRes = runHeadless(level, initSched);
  if (initRes.status === 'won') return { schedule: initSched, res: initRes };

  const pq = [
    {
      schedule: initSched,
      res: initRes,
      depth: 0,
      score: initRes.deliveredCount * 200 + initRes.time,
    },
  ];
  visited.add(encode(initSched));
  let expansions = 0;

  while (pq.length > 0 && expansions < MAX_EXPANSIONS) {
    pq.sort((a, b) => b.score - a.score);
    const { schedule, res, depth } = pq.shift();
    expansions += 1;

    if (res.status !== 'failed' || depth >= maxDepth) continue;

    const tFail = res.time;
    const fail = res.failReason;

    // Identify which dials could fix this failure
    const candidateDialIdxs = new Set();
    if (fail.type === 'GATE_COLLISION') {
      for (const g of level.gates || []) {
        const b = prep.beltMap.get(g.beltId);
        candidateDialIdxs.add(b.dialIndex);
        for (const up of prep.belts) {
          if (up.nextBeltId === b.id) candidateDialIdxs.add(up.dialIndex);
        }
      }
    } else if (fail.type === 'CRATE_COLLISION' || fail.type === 'SPAWNER_JAM') {
      for (let i = 0; i < level.dials.length; i++) candidateDialIdxs.add(i);
    }

    const offsets = [0.7, 1.4, 2.2];
    const durations = [1.0, 2.0];

    for (const dIdx of candidateDialIdxs) {
      for (const off of offsets) {
        const tStart = Math.max(0.5, Number((tFail - off).toFixed(2)));
        const curDials = dialsAt(schedule, tStart);
        const origVal = curDials[dIdx];

        for (const newVal of [0, 1, 2, 3]) {
          if (newVal === origVal) continue;

          // Option A: Hold newVal from tStart
          const modPerm = schedule
            .filter((e) => e.time < tStart - 1e-6)
            .map((e) => ({ time: e.time, dials: [...e.dials] }));
          const dStart = [...curDials];
          dStart[dIdx] = newVal;
          modPerm.push({ time: tStart, dials: dStart });
          const cleanPerm = normalizeSchedule(modPerm);
          const keyPerm = encode(cleanPerm);
          if (!visited.has(keyPerm)) {
            visited.add(keyPerm);
            const rPerm = runHeadless(level, cleanPerm);
            if (rPerm.status === 'won') return { schedule: cleanPerm, res: rPerm };
            if (rPerm.status === 'failed' && rPerm.time > tFail - 0.1) {
              pq.push({
                schedule: cleanPerm,
                res: rPerm,
                depth: depth + 1,
                score: rPerm.deliveredCount * 200 + rPerm.time - (depth + 1) * 4,
              });
            }
          }

          // Option B: Pulse newVal for dur seconds, then restore origVal
          for (const dur of durations) {
            const tEnd = Number((tStart + dur).toFixed(2));
            const modPulse = schedule
              .filter((e) => e.time < tStart - 1e-6)
              .map((e) => ({ time: e.time, dials: [...e.dials] }));
            const d1 = [...curDials];
            d1[dIdx] = newVal;
            const d2 = [...curDials];
            d2[dIdx] = origVal;
            modPulse.push({ time: tStart, dials: d1 });
            modPulse.push({ time: tEnd, dials: d2 });
            const cleanPulse = normalizeSchedule(modPulse);
            const keyPulse = encode(cleanPulse);
            if (!visited.has(keyPulse)) {
              visited.add(keyPulse);
              const rPulse = runHeadless(level, cleanPulse);
              if (rPulse.status === 'won') return { schedule: cleanPulse, res: rPulse };
              if (rPulse.status === 'failed' && rPulse.time > tFail - 0.1) {
                pq.push({
                  schedule: cleanPulse,
                  res: rPulse,
                  depth: depth + 1,
                  score: rPulse.deliveredCount * 200 + rPulse.time - (depth + 1) * 4,
                });
              }
            }
          }
        }
      }
    }
  }
  return null;
}

/**
 * Search for a winning dial schedule:
 * 1. Prefer a single initial dial adjustment at t=0.5s (with best slack).
 * 2. Fallback to conflict-driven repair from the best-progress base speeds.
 */
function solveLevel(level) {
  const numDials = level.dials.length;
  const combos = generateSpeedCombinations(numDials, [1, 2, 3]);

  // Step 1: Single setting at t = 0.5s
  let bestSingle = null;
  const scoredBases = [];
  for (const dials of combos) {
    const schedule = [{ time: 0.5, dials }];
    const res = runHeadless(level, schedule);
    if (res.status === 'won') {
      if (!bestSingle || res.minSlack > bestSingle.res.minSlack) {
        bestSingle = { schedule, res };
      }
    } else {
      const score = res.deliveredCount * 100 + res.time;
      scoredBases.push({ dials, score });
    }
  }
  if (bestSingle) return bestSingle;

  // Step 2: Single setting at t = 0.0s
  for (const dials of combos) {
    const schedule = [{ time: 0.0, dials }];
    const res = runHeadless(level, schedule);
    if (res.status === 'won') {
      if (!bestSingle || res.minSlack > bestSingle.res.minSlack) {
        bestSingle = { schedule, res };
      }
    }
  }
  if (bestSingle) return bestSingle;

  // Step 3: Conflict-driven repair starting from top base combinations
  scoredBases.sort((a, b) => b.score - a.score);
  const topBases = scoredBases.slice(0, 6);
  for (const base of topBases) {
    const sol = repairSchedule(level, base.dials, 10);
    if (sol) return sol;
  }

  return null;
}

/**
 * Verify Levels 1-4 have >= 1.5s slack on every collision AND a >= 1.5s sloppy timing window.
 */
function verifySloppyPlay(level, solution) {
  const { schedule, res } = solution;
  if (res.minSlack < 1.5) {
    throw new Error(
      `Level ${level.id} (${level.name}) minSlack=${res.minSlack.toFixed(2)}s < 1.50s`
    );
  }
  // Test sloppy reaction timing across a 1.5s wide window [0.0s .. 1.5s] for the initial change
  const testTimes = [0.0, 0.3, 0.6, 0.9, 1.2, 1.5];
  for (const t of testTimes) {
    const shifted = schedule.map((ev, idx) =>
      idx === 0 ? { time: t, dials: ev.dials } : ev
    );
    const r = runHeadless(level, shifted);
    if (r.status !== 'won') {
      throw new Error(
        `Level ${level.id} (${level.name}) failed sloppy-play check at t=${t}s: ${r.failReason?.message || r.status}`
      );
    }
    if (r.minSlack < 1.5) {
      throw new Error(
        `Level ${level.id} (${level.name}) sloppy-play at t=${t}s has minSlack=${r.minSlack.toFixed(2)}s < 1.50s`
      );
    }
  }
}

function formatSchedule(level, schedule) {
  return schedule
    .map((ev) => {
      const pairs = ev.dials.map((val, idx) => `${level.dials[idx].id}=${val}`).join(', ');
      return `t=${ev.time.toFixed(1)}s [${pairs}]`;
    })
    .join(' -> ');
}

function main() {
  console.log('Canal Belts — Build & Headless Level Verification');
  console.log(`Shared dial speeds: [${DIAL_SPEEDS.join(', ')}] units/sec\n`);

  validateStructure();

  let allPassed = true;
  for (const level of LEVELS) {
    // Confirm untouched fails (teaches the puzzle)
    const untouched = runHeadless(level, []);
    if (untouched.status === 'won') {
      console.error(`FAIL: Level ${level.id} (${level.name}) wins without touching any dial!`);
      allPassed = false;
      continue;
    }

    const sol = solveLevel(level);
    if (!sol) {
      console.error(`FAIL: Level ${level.id} (${level.name}) has NO winning dial sequence!`);
      allPassed = false;
      continue;
    }

    let slackNote = '';
    if (level.id <= 4) {
      try {
        verifySloppyPlay(level, sol);
        slackNote = ` | slack=${sol.res.minSlack.toFixed(2)}s (sloppy 0.0..1.5s OK)`;
      } catch (err) {
        console.error(`FAIL: ${err.message}`);
        allPassed = false;
        continue;
      }
    } else {
      slackNote = ` | minSlack=${sol.res.minSlack.toFixed(2)}s`;
    }

    console.log(
      `PASS L${String(level.id).padStart(2, '0')} ${level.name.padEnd(18)} | ` +
        `time=${sol.res.time.toFixed(1)}s${slackNote}`
    );
    console.log(`     Winning dials: ${formatSchedule(level, sol.schedule)}`);
  }

  if (!allPassed) {
    console.error('\nBuild verification FAILED.');
    process.exit(1);
  }
  console.log('\nAll 10 levels verified and solvable.');

  buildBrowserBundle();
}

/**
 * Emit a self-contained classic script bundle (src/bundle.js) from the ES modules
 * so index.html works identically over file:// (double-click) and http://.
 */
function buildBrowserBundle() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const sources = ['src/levels.js', 'src/sim.js', 'src/renderer.js', 'src/main.js'];
  const chunks = sources.map((rel) => {
    const raw = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const stripped = raw
      .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\r?\n?/gm, '')
      .replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
    return `// --- ${rel} ---\n${stripped.trim()}`;
  });
  const out = `// Auto-generated by scripts/build.js. Do not edit directly.\n'use strict';\n(() => {\n${chunks.join('\n\n')}\n})();\n`;
  const outPath = path.join(rootDir, 'src', 'bundle.js');
  fs.writeFileSync(outPath, out, 'utf8');
  console.log('Generated browser bundle: src/bundle.js');
}

main();
