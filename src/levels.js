/**
 * Data-driven definitions for all 10 Canal Belts levels.
 * All levels are unlocked from the start and share the exact same speed table.
 * Difficulty increases via crate count, merges, and gate timers—never faster belts.
 */

export const LEVELS = [
  {
    id: 1,
    name: 'Calm channel',
    subtitle: 'One belt, one dial starting at 0, 3 crates.',
    lesson: 'A stopped belt piles crates up at the spawner. Turn the dial up to keep the channel clear.',
    dials: [
      { id: 'd1', label: 'Channel A', initial: 0 },
    ],
    belts: [
      {
        id: 'A',
        label: 'Channel A',
        dialId: 'd1',
        nextBeltId: null,
        points: [
          { x: 180, y: 280 },
          { x: 820, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 5.5, 10.5] },
    ],
    gates: [],
  },

  {
    id: 2,
    name: 'Catch-up',
    subtitle: 'Two belts in a row, 2 dials, 4 crates.',
    lesson: 'If the second belt is slower, crates bunch up and touch. Match speeds across the handoff.',
    dials: [
      { id: 'd1', label: 'Belt A', initial: 2 },
      { id: 'd2', label: 'Belt B', initial: 1 },
    ],
    belts: [
      {
        id: 'A',
        label: 'Belt A',
        dialId: 'd1',
        nextBeltId: 'B',
        points: [
          { x: 140, y: 280 },
          { x: 460, y: 280 },
        ],
      },
      {
        id: 'B',
        label: 'Belt B',
        dialId: 'd2',
        nextBeltId: null,
        points: [
          { x: 460, y: 280 },
          { x: 860, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 2.9, 5.3, 7.7] },
    ],
    gates: [],
  },

  {
    id: 3,
    name: 'Confluence',
    subtitle: 'Two belts merge into one at equal speeds, 3 dials, 6 crates.',
    lesson: 'Both feeders arrive at the merge together. Slow one feeder down so crates zipper cleanly.',
    dials: [
      { id: 'd1', label: 'North A', initial: 3 },
      { id: 'd2', label: 'South B', initial: 3 },
      { id: 'd3', label: 'Main C', initial: 3 },
    ],
    belts: [
      {
        id: 'A',
        label: 'North A',
        dialId: 'd1',
        nextBeltId: 'C',
        points: [
          { x: 60, y: 65 },
          { x: 380, y: 65 },
          { x: 540, y: 280 },
        ],
      },
      {
        id: 'B',
        label: 'South B',
        dialId: 'd2',
        nextBeltId: 'C',
        points: [
          { x: 60, y: 495 },
          { x: 380, y: 495 },
          { x: 540, y: 280 },
        ],
      },
      {
        id: 'C',
        label: 'Main C',
        dialId: 'd3',
        nextBeltId: null,
        points: [
          { x: 540, y: 280 },
          { x: 910, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 9.0, 17.5] },
      { beltId: 'B', times: [0.5, 9.0, 17.5] },
    ],
    gates: [],
  },

  {
    id: 4,
    name: 'First gate',
    subtitle: 'One belt with one timed gate, 4 crates.',
    lesson: 'Generous floodgate timers: adjust speed so every crate glides through while the gate is green.',
    dials: [
      { id: 'd1', label: 'Channel A', initial: 3 },
    ],
    belts: [
      {
        id: 'A',
        label: 'Channel A',
        dialId: 'd1',
        nextBeltId: null,
        points: [
          { x: 140, y: 280 },
          { x: 860, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 7.5, 14.5, 21.5] },
    ],
    gates: [
      {
        id: 'G1',
        label: 'Gate 1',
        beltId: 'A',
        s: 390,
        openDuration: 5.2,
        closedDuration: 1.8,
        phaseOffset: 3.5,
      },
    ],
  },

  {
    id: 5,
    name: 'Silted floodgates',
    subtitle: 'Three-belt zigzag with two gates, 5 crates spaced widely.',
    lesson: 'Coordinate speeds across two alternating floodgates along the zigzag channel.',
    dials: [
      { id: 'd1', label: 'Upper A', initial: 2 },
      { id: 'd2', label: 'Zigzag B', initial: 2 },
      { id: 'd3', label: 'Lower C', initial: 2 },
    ],
    belts: [
      {
        id: 'A',
        label: 'Upper A',
        dialId: 'd1',
        nextBeltId: 'B',
        points: [
          { x: 180, y: 120 },
          { x: 760, y: 190 },
        ],
      },
      {
        id: 'B',
        label: 'Zigzag B',
        dialId: 'd2',
        nextBeltId: 'C',
        points: [
          { x: 760, y: 190 },
          { x: 220, y: 330 },
        ],
      },
      {
        id: 'C',
        label: 'Lower C',
        dialId: 'd3',
        nextBeltId: null,
        points: [
          { x: 220, y: 330 },
          { x: 840, y: 430 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 6.5, 12.5, 18.5, 24.5] },
    ],
    gates: [
      {
        id: 'G1',
        label: 'Silt Gate 1',
        beltId: 'B',
        s: 280,
        openDuration: 4.0,
        closedDuration: 2.0,
        phaseOffset: 2.0,
      },
      {
        id: 'G2',
        label: 'Silt Gate 2',
        beltId: 'C',
        s: 310,
        openDuration: 4.0,
        closedDuration: 2.0,
        phaseOffset: 4.5,
      },
    ],
  },

  {
    id: 6,
    name: 'Three rivers',
    subtitle: 'Three belts merge into one, 4 dials, 6 crates.',
    lesson: 'Three feeders converge on one outlet. Spread their speeds so all three rivers interleave.',
    dials: [
      { id: 'd1', label: 'North A', initial: 2 },
      { id: 'd2', label: 'Middle B', initial: 2 },
      { id: 'd3', label: 'South C', initial: 2 },
      { id: 'd4', label: 'Outflow D', initial: 2 },
    ],
    belts: [
      {
        id: 'A',
        label: 'North A',
        dialId: 'd1',
        nextBeltId: 'D',
        points: [
          { x: 160, y: 110 },
          { x: 520, y: 280 },
        ],
      },
      {
        id: 'B',
        label: 'Middle B',
        dialId: 'd2',
        nextBeltId: 'D',
        points: [
          { x: 120, y: 280 },
          { x: 520, y: 280 },
        ],
      },
      {
        id: 'C',
        label: 'South C',
        dialId: 'd3',
        nextBeltId: 'D',
        points: [
          { x: 160, y: 450 },
          { x: 520, y: 280 },
        ],
      },
      {
        id: 'D',
        label: 'Outflow D',
        dialId: 'd4',
        nextBeltId: null,
        points: [
          { x: 520, y: 280 },
          { x: 880, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 6.5] },
      { beltId: 'B', times: [0.5, 6.5] },
      { beltId: 'C', times: [0.5, 6.5] },
    ],
    gates: [],
  },

  {
    id: 7,
    name: 'Merge then gate',
    subtitle: 'Two belts merge into a gated belt, 3 dials, 6 crates.',
    lesson: 'Separate the feeders at the merge, then pace the outlet belt to clear the floodgate.',
    dials: [
      { id: 'd1', label: 'North A', initial: 2 },
      { id: 'd2', label: 'South B', initial: 2 },
      { id: 'd3', label: 'Gated C', initial: 2 },
    ],
    belts: [
      {
        id: 'A',
        label: 'North A',
        dialId: 'd1',
        nextBeltId: 'C',
        points: [
          { x: 160, y: 130 },
          { x: 460, y: 280 },
        ],
      },
      {
        id: 'B',
        label: 'South B',
        dialId: 'd2',
        nextBeltId: 'C',
        points: [
          { x: 160, y: 430 },
          { x: 460, y: 280 },
        ],
      },
      {
        id: 'C',
        label: 'Gated C',
        dialId: 'd3',
        nextBeltId: null,
        points: [
          { x: 460, y: 280 },
          { x: 870, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 6.5, 12.5] },
      { beltId: 'B', times: [0.5, 6.5, 12.5] },
    ],
    gates: [
      {
        id: 'G1',
        label: 'Outlet Gate',
        beltId: 'C',
        s: 230,
        openDuration: 4.0,
        closedDuration: 2.0,
        phaseOffset: 2.5,
      },
    ],
  },

  {
    id: 8,
    name: 'Staggered feeders',
    subtitle: 'Two spawners on different rhythms feeding a merge, plus a gate after it. 4 dials, 8 crates.',
    lesson: 'Uneven feeder cadences drift into alignment—watch the merge and time the downstream gate.',
    dials: [
      { id: 'd1', label: 'Feeder A', initial: 2 },
      { id: 'd2', label: 'Feeder B', initial: 2 },
      { id: 'd3', label: 'Merge C', initial: 2 },
      { id: 'd4', label: 'Gate Belt D', initial: 2 },
    ],
    belts: [
      {
        id: 'A',
        label: 'Feeder A',
        dialId: 'd1',
        nextBeltId: 'C',
        points: [
          { x: 120, y: 130 },
          { x: 370, y: 280 },
        ],
      },
      {
        id: 'B',
        label: 'Feeder B',
        dialId: 'd2',
        nextBeltId: 'C',
        points: [
          { x: 120, y: 430 },
          { x: 370, y: 280 },
        ],
      },
      {
        id: 'C',
        label: 'Merge C',
        dialId: 'd3',
        nextBeltId: 'D',
        points: [
          { x: 370, y: 280 },
          { x: 600, y: 280 },
        ],
      },
      {
        id: 'D',
        label: 'Gate Belt D',
        dialId: 'd4',
        nextBeltId: null,
        points: [
          { x: 600, y: 280 },
          { x: 890, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 4.5, 8.5, 12.5] },
      { beltId: 'B', times: [1.5, 7.0, 12.5, 18.0] },
    ],
    gates: [
      {
        id: 'G1',
        label: 'Canal Gate',
        beltId: 'D',
        s: 160,
        openDuration: 4.0,
        closedDuration: 2.0,
        phaseOffset: 2.0,
      },
    ],
  },

  {
    id: 9,
    name: 'Double merge',
    subtitle: 'A+B merge into C, C+D merge into E, gate on E. 5 dials, 8 crates.',
    lesson: 'Two cascaded confluences feed one gated channel. Keep both merges clean before E.',
    dials: [
      { id: 'd1', label: 'Branch A', initial: 2 },
      { id: 'd2', label: 'Branch B', initial: 2 },
      { id: 'd3', label: 'Stem C', initial: 2 },
      { id: 'd4', label: 'Tributary D', initial: 2 },
      { id: 'd5', label: 'Delta E', initial: 2 },
    ],
    belts: [
      {
        id: 'A',
        label: 'Branch A',
        dialId: 'd1',
        nextBeltId: 'C',
        points: [
          { x: 110, y: 110 },
          { x: 350, y: 200 },
        ],
      },
      {
        id: 'B',
        label: 'Branch B',
        dialId: 'd2',
        nextBeltId: 'C',
        points: [
          { x: 110, y: 290 },
          { x: 350, y: 200 },
        ],
      },
      {
        id: 'C',
        label: 'Stem C',
        dialId: 'd3',
        nextBeltId: 'E',
        points: [
          { x: 350, y: 200 },
          { x: 590, y: 280 },
        ],
      },
      {
        id: 'D',
        label: 'Tributary D',
        dialId: 'd4',
        nextBeltId: 'E',
        points: [
          { x: 230, y: 450 },
          { x: 590, y: 280 },
        ],
      },
      {
        id: 'E',
        label: 'Delta E',
        dialId: 'd5',
        nextBeltId: null,
        points: [
          { x: 590, y: 280 },
          { x: 900, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 6.5, 12.5] },
      { beltId: 'B', times: [0.5, 6.5, 12.5] },
      { beltId: 'D', times: [2.0, 9.0] },
    ],
    gates: [
      {
        id: 'G1',
        label: 'Delta Gate',
        beltId: 'E',
        s: 170,
        openDuration: 4.2,
        closedDuration: 1.8,
        phaseOffset: 2.2,
      },
    ],
  },

  {
    id: 10,
    name: 'Braided delta',
    subtitle: 'Finale: two merges, two gates, 5 dials, 12 crates.',
    lesson: 'The only level with tight floodgate timers. Adjust dials on the fly to thread both gates.',
    dials: [
      { id: 'd1', label: 'Branch A', initial: 2 },
      { id: 'd2', label: 'Branch B', initial: 2 },
      { id: 'd3', label: 'Stem C', initial: 2 },
      { id: 'd4', label: 'Tributary D', initial: 2 },
      { id: 'd5', label: 'Delta E', initial: 2 },
    ],
    belts: [
      {
        id: 'A',
        label: 'Branch A',
        dialId: 'd1',
        nextBeltId: 'C',
        points: [
          { x: 100, y: 110 },
          { x: 340, y: 200 },
        ],
      },
      {
        id: 'B',
        label: 'Branch B',
        dialId: 'd2',
        nextBeltId: 'C',
        points: [
          { x: 100, y: 290 },
          { x: 340, y: 200 },
        ],
      },
      {
        id: 'C',
        label: 'Stem C',
        dialId: 'd3',
        nextBeltId: 'E',
        points: [
          { x: 340, y: 200 },
          { x: 580, y: 280 },
        ],
      },
      {
        id: 'D',
        label: 'Tributary D',
        dialId: 'd4',
        nextBeltId: 'E',
        points: [
          { x: 200, y: 450 },
          { x: 580, y: 280 },
        ],
      },
      {
        id: 'E',
        label: 'Delta E',
        dialId: 'd5',
        nextBeltId: null,
        points: [
          { x: 580, y: 280 },
          { x: 910, y: 280 },
        ],
      },
    ],
    spawners: [
      { beltId: 'A', times: [0.5, 6.5, 12.5, 18.5] },
      { beltId: 'B', times: [0.5, 6.5, 12.5, 18.5] },
      { beltId: 'D', times: [2.5, 8.5, 14.5, 20.5] },
    ],
    gates: [
      {
        id: 'G1',
        label: 'Upper Lock',
        beltId: 'C',
        s: 130,
        openDuration: 1.8,
        closedDuration: 1.2,
        phaseOffset: 0.5,
      },
      {
        id: 'G2',
        label: 'Delta Lock',
        beltId: 'E',
        s: 180,
        openDuration: 1.8,
        closedDuration: 1.2,
        phaseOffset: 0.4,
      },
    ],
  },
];
