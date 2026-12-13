import type { FigureImplement, FigurePose } from "@/lib/domain/exercises/figure";

/**
 * Geometrie der Übungs-Piktogramme (eigene Zeichnungen, viewBox 0 0 48 48).
 * Seitenansicht blickt nach rechts. Gliedmaßen: [Schulter, Ellenbogen, Hand] bzw. [Hüfte, Knie, Fuß].
 */
export type Pt = readonly [number, number];
export type Limb = readonly [Pt, Pt, Pt];

export interface PoseDef {
  view: "side" | "front";
  head: Pt;
  /** Rumpf als Linienzüge (Seite: Schulter→Hüfte; Front: Schulterlinie, Wirbelsäule, Hüftlinie). */
  torso: readonly (readonly Pt[])[];
  arms: readonly Limb[];
  legs: readonly Limb[];
  /** Geräte und Boden als SVG-Pfade (dezent gezeichnet). */
  props?: readonly string[];
  /** Bewegungspfeile. */
  arrows?: readonly string[];
  /** Kreise (z. B. Polster, Rolle): [x, y, r]. */
  circles?: readonly (readonly [number, number, number])[];
  /** Wo Hantel/Kettlebell sitzen, falls nicht an den Händen. */
  holdAt?: readonly Pt[];
  /** Kabelzug: Umlenkrollen je Arm (Standard: oben). */
  anchors?: readonly Pt[];
  /** Erlaubte Geräte (Standard: alle). */
  allow?: readonly Exclude<FigureImplement, null>[];
}

const FRONT_TORSO: PoseDef["torso"] = [
  [
    [18, 14],
    [30, 14],
  ],
  [
    [24, 14],
    [24, 28],
  ],
  [
    [21, 28],
    [27, 28],
  ],
];
const FRONT_LEGS: readonly Limb[] = [
  [
    [21, 28],
    [20.5, 36.5],
    [20, 45],
  ],
  [
    [27, 28],
    [27.5, 36.5],
    [28, 45],
  ],
];
const SIDE_STAND = {
  head: [24, 8] as Pt,
  torso: [
    [
      [24, 13],
      [24, 27],
    ],
  ] as PoseDef["torso"],
  legs: [
    [
      [24, 27],
      [24, 36],
      [24, 45],
    ],
  ] as readonly Limb[],
};
const FLOOR = "M2 45H46";

export const POSES: Record<FigurePose, PoseDef> = {
  bench_press: {
    view: "side",
    head: [8.5, 29.5],
    torso: [
      [
        [13, 30],
        [28, 30],
      ],
    ],
    arms: [
      [
        [15, 30],
        [15, 23],
        [15, 16],
      ],
    ],
    legs: [
      [
        [28, 30],
        [35, 25],
        [38, 41],
      ],
    ],
    props: ["M5 34H36", "M9 34V44", "M32 34V44"],
  },
  push_up: {
    view: "side",
    head: [38.5, 23],
    torso: [
      [
        [34, 26.5],
        [18, 32],
      ],
    ],
    arms: [
      [
        [33, 27],
        [33, 34],
        [33, 41],
      ],
    ],
    legs: [
      [
        [18, 32],
        [11, 35],
        [4, 38.5],
      ],
    ],
    props: ["M2 42H46"],
  },
  seated_press: {
    view: "side",
    head: [15, 9.5],
    torso: [
      [
        [14, 15],
        [14, 30],
      ],
    ],
    arms: [
      [
        [14, 16],
        [21, 18],
        [28.5, 18],
      ],
    ],
    legs: [
      [
        [14, 30],
        [23, 31],
        [24, 43],
      ],
    ],
    props: ["M9 9V44", "M9 31H22", "M30 13V24"],
    anchors: [[46, 18]],
  },
  dip: {
    view: "side",
    head: [25, 8.5],
    torso: [
      [
        [24.5, 14],
        [23, 28],
      ],
    ],
    arms: [
      [
        [24.5, 14.5],
        [18.5, 20],
        [24, 26],
      ],
    ],
    legs: [
      [
        [23, 28],
        [27, 35.5],
        [22, 41],
      ],
    ],
    props: ["M14 26.5H38", "M35 26.5V45"],
    allow: [],
  },
  overhead_press: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [13, 9],
        [15, 2.5],
      ],
      [
        [30, 14],
        [35, 9],
        [33, 2.5],
      ],
    ],
    legs: FRONT_LEGS,
  },
  pull_up: {
    view: "front",
    head: [24, 12.5],
    torso: [
      [
        [18, 18],
        [30, 18],
      ],
      [
        [24, 18],
        [24, 31],
      ],
      [
        [21, 31],
        [27, 31],
      ],
    ],
    arms: [
      [
        [18, 18],
        [12.5, 12],
        [14, 5],
      ],
      [
        [30, 18],
        [35.5, 12],
        [34, 5],
      ],
    ],
    legs: [
      [
        [21, 31],
        [20.5, 38],
        [22, 45],
      ],
      [
        [27, 31],
        [27.5, 38],
        [26, 45],
      ],
    ],
    props: ["M8 5H40"],
    anchors: [[24, 0]],
    holdAt: [[24, 5]],
    allow: ["cable"],
  },
  bent_row: {
    view: "side",
    head: [35.5, 14],
    torso: [
      [
        [31, 17.5],
        [17, 23],
      ],
    ],
    arms: [
      [
        [31, 18],
        [25, 24],
        [29, 30.5],
      ],
    ],
    legs: [
      [
        [17, 23],
        [22.5, 33],
        [18.5, 44],
      ],
    ],
    anchors: [[46, 40]],
  },
  seated_row: {
    view: "side",
    head: [14.5, 12.5],
    torso: [
      [
        [14, 18],
        [12.5, 33],
      ],
    ],
    arms: [
      [
        [14, 19],
        [21.5, 22],
        [29, 24],
      ],
    ],
    legs: [
      [
        [12.5, 33],
        [24, 28],
        [37, 35],
      ],
    ],
    props: ["M5 34.5H20", "M8 34.5V44", "M40 29V44"],
    anchors: [[46, 26]],
    allow: ["cable", "band"],
  },
  squat: {
    view: "side",
    head: [22, 12.5],
    torso: [
      [
        [21, 18],
        [13.5, 30],
      ],
    ],
    arms: [
      [
        [21, 18.5],
        [16, 23],
        [19.5, 17.5],
      ],
    ],
    legs: [
      [
        [13.5, 30],
        [25, 33],
        [21, 44.5],
      ],
    ],
    holdAt: [[19.5, 16.5]],
  },
  leg_press: {
    view: "side",
    head: [8, 18],
    torso: [
      [
        [10.5, 23],
        [17, 36],
      ],
    ],
    arms: [
      [
        [10.5, 23.5],
        [12.5, 30.5],
        [18.5, 37],
      ],
    ],
    legs: [
      [
        [17, 36],
        [26, 25.5],
        [36, 29.5],
      ],
    ],
    props: ["M4 21L14 40H26", "M38 18L42 40", "M19 40V45"],
  },
  hinge: {
    view: "side",
    head: [33.5, 14.5],
    torso: [
      [
        [30, 18],
        [16, 23],
      ],
    ],
    arms: [
      [
        [30, 18.5],
        [29.5, 26],
        [29, 33],
      ],
    ],
    legs: [
      [
        [16, 23],
        [21, 33.5],
        [18, 44.5],
      ],
    ],
    anchors: [[46, 44]],
  },
  lunge: {
    view: "side",
    head: [24, 7],
    torso: [
      [
        [24, 12],
        [24, 26],
      ],
    ],
    arms: [
      [
        [24, 13],
        [24, 20],
        [24, 27],
      ],
    ],
    legs: [
      [
        [24, 26],
        [32.5, 30.5],
        [32.5, 44.5],
      ],
      [
        [24, 26],
        [19, 37],
        [9.5, 40.5],
      ],
    ],
  },
  leg_extension: {
    view: "side",
    head: [14.5, 8.5],
    torso: [
      [
        [14, 14],
        [14, 30],
      ],
    ],
    arms: [
      [
        [14, 15],
        [15.5, 22.5],
        [19.5, 30],
      ],
    ],
    legs: [
      [
        [14, 30],
        [24, 30.5],
        [33, 24.5],
      ],
    ],
    props: ["M9 8V44", "M9 31.5H25", "M20 31.5V44"],
    circles: [[35.5, 26.5, 2.4]],
  },
  leg_curl: {
    view: "side",
    head: [6.5, 27.5],
    torso: [
      [
        [11, 30],
        [25, 30],
      ],
    ],
    arms: [
      [
        [12, 30.5],
        [10.5, 37],
        [15, 41],
      ],
    ],
    legs: [
      [
        [25, 30],
        [34.5, 30],
        [32.5, 20.5],
      ],
    ],
    props: ["M4 33.5H37", "M8 33.5V44", "M32 33.5V44"],
    circles: [[35, 19, 2.4]],
  },
  hip_thrust: {
    view: "side",
    head: [6.5, 24],
    torso: [
      [
        [10.5, 27.5],
        [25, 23.5],
      ],
    ],
    arms: [
      [
        [11, 27.5],
        [16.5, 30.5],
        [22.5, 25],
      ],
    ],
    legs: [
      [
        [25, 23.5],
        [33.5, 27.5],
        [35, 44.5],
      ],
    ],
    props: ["M2 30.5H12.5", "M5 30.5V44.5"],
    holdAt: [[24.5, 21]],
  },
  adduction: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [16.5, 21],
        [16, 28],
      ],
      [
        [30, 14],
        [31.5, 21],
        [32, 28],
      ],
    ],
    legs: [
      [
        [21, 28],
        [20.5, 36.5],
        [20, 45],
      ],
      [
        [27, 28],
        [33.5, 34.5],
        [40, 41],
      ],
    ],
    arrows: ["M43 33.5L36.5 37.5", "M36.5 37.5l3.7 -0.1", "M36.5 37.5l1.6 -3.3"],
    anchors: [[46, 44]],
    allow: ["cable", "band"],
  },
  abduction: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [16.5, 21],
        [16, 28],
      ],
      [
        [30, 14],
        [31.5, 21],
        [32, 28],
      ],
    ],
    legs: [
      [
        [21, 28],
        [20.5, 36.5],
        [20, 45],
      ],
      [
        [27, 28],
        [33.5, 34.5],
        [40, 41],
      ],
    ],
    arrows: ["M36.5 30L43 26", "M43 26l-3.7 0.1", "M43 26l-1.6 3.3"],
    anchors: [[4, 44]],
    allow: ["cable", "band"],
  },
  curl: {
    view: "side",
    ...SIDE_STAND,
    arms: [
      [
        [24, 14],
        [24, 21],
        [30.5, 16.5],
      ],
    ],
    anchors: [[44, 44]],
  },
  pushdown: {
    view: "side",
    ...SIDE_STAND,
    arms: [
      [
        [24, 14],
        [24.5, 21],
        [30, 26],
      ],
    ],
    anchors: [[33, 1]],
  },
  overhead_extension: {
    view: "side",
    ...SIDE_STAND,
    head: [23, 9],
    arms: [
      [
        [24, 14],
        [26, 5.5],
        [19.5, 3],
      ],
    ],
    anchors: [[2, 30]],
  },
  lateral_raise: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [11, 14.5],
        [4, 15.5],
      ],
      [
        [30, 14],
        [37, 14.5],
        [44, 15.5],
      ],
    ],
    legs: FRONT_LEGS,
    anchors: [
      [44, 45],
      [4, 45],
    ],
  },
  front_raise: {
    view: "side",
    ...SIDE_STAND,
    arms: [
      [
        [24, 14],
        [31, 14],
        [38, 14],
      ],
    ],
    anchors: [[30, 45]],
  },
  external_rotation: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [17, 21.5],
        [9.5, 22],
      ],
      [
        [30, 14],
        [31, 21.5],
        [38.5, 22],
      ],
    ],
    legs: FRONT_LEGS,
    arrows: ["M5 16Q4.5 20 6.5 24", "M38 26.5Q42 28 44 25"],
    anchors: [
      [24, 22],
      [24, 22],
    ],
    allow: ["dumbbell", "cable", "band"],
  },
  fly: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [11, 17.5],
        [18, 23.5],
      ],
      [
        [30, 14],
        [37, 17.5],
        [30, 23.5],
      ],
    ],
    legs: FRONT_LEGS,
    anchors: [
      [3, 3],
      [45, 3],
    ],
  },
  reverse_fly: {
    view: "side",
    head: [35.5, 14],
    torso: [
      [
        [31, 17.5],
        [17, 23],
      ],
    ],
    arms: [
      [
        [31, 18],
        [29, 11],
        [27.5, 4],
      ],
    ],
    legs: [
      [
        [17, 23],
        [22.5, 33],
        [18.5, 44],
      ],
    ],
    anchors: [[46, 40]],
  },
  shrug: {
    view: "front",
    head: [24, 7.5],
    torso: [
      [
        [18, 12.5],
        [30, 12.5],
      ],
      [
        [24, 12.5],
        [24, 28],
      ],
      [
        [21, 28],
        [27, 28],
      ],
    ],
    arms: [
      [
        [18, 12.5],
        [17, 20],
        [16.5, 27.5],
      ],
      [
        [30, 12.5],
        [31, 20],
        [31.5, 27.5],
      ],
    ],
    legs: FRONT_LEGS,
    arrows: ["M11 12V4.5", "M11 4.5l-2.3 2.6", "M11 4.5l2.3 2.6", "M37 12V4.5", "M37 4.5l-2.3 2.6", "M37 4.5l2.3 2.6"],
  },
  calf_raise: {
    view: "side",
    head: [24, 5],
    torso: [
      [
        [24, 10],
        [24, 24],
      ],
    ],
    arms: [
      [
        [24, 11],
        [24, 18],
        [24, 25],
      ],
    ],
    legs: [
      [
        [24, 24],
        [24, 32],
        [26, 39.5],
      ],
    ],
    props: ["M17 45V40H34V45", "M26 39.5H31"],
    arrows: ["M38 37V28", "M38 28l-2.3 2.6", "M38 28l2.3 2.6"],
  },
  crunch: {
    view: "side",
    head: [13, 28],
    torso: [
      [
        [17, 32],
        [26, 41],
      ],
    ],
    arms: [
      [
        [17.5, 32],
        [19.5, 25.5],
        [12.5, 25],
      ],
    ],
    legs: [
      [
        [26, 41],
        [34, 32],
        [41.5, 42],
      ],
    ],
    props: ["M2 45H46"],
  },
  plank: {
    view: "side",
    head: [39.5, 28],
    torso: [
      [
        [35, 31],
        [19, 34.5],
      ],
    ],
    arms: [
      [
        [35, 31.5],
        [35, 41],
        [42.5, 41],
      ],
    ],
    legs: [
      [
        [19, 34.5],
        [11, 37.5],
        [4, 41],
      ],
    ],
    props: ["M2 43.5H46"],
  },
  twist: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [24, 21.5],
        [33.5, 22.5],
      ],
      [
        [30, 14],
        [35.5, 19],
        [33.5, 22.5],
      ],
    ],
    legs: FRONT_LEGS,
    arrows: ["M12 26Q24 33 37 27", "M37 27l-3.6 -0.6", "M37 27l-2 3"],
    holdAt: [[35.5, 22.5]],
    anchors: [[46, 18]],
  },
  wrist: {
    view: "side",
    ...SIDE_STAND,
    arms: [
      [
        [24, 14],
        [24, 21],
        [32, 21],
      ],
    ],
    arrows: ["M36 15.5Q40 18.5 37.5 24.5", "M37.5 24.5l-0.4 -3.6", "M37.5 24.5l2.9 -2"],
    allow: ["barbell", "dumbbell", "kettlebell"],
  },
  carry: {
    view: "side",
    head: [24, 7],
    torso: [
      [
        [24, 12],
        [24, 26],
      ],
    ],
    arms: [
      [
        [24, 13],
        [24.5, 20],
        [24.5, 27.5],
      ],
    ],
    legs: [
      [
        [24, 26],
        [28.5, 35],
        [31, 44.5],
      ],
      [
        [24, 26],
        [20.5, 35],
        [16, 43.5],
      ],
    ],
    allow: ["dumbbell", "kettlebell", "barbell"],
  },
  overhead_lift: {
    view: "side",
    head: [24, 11],
    torso: [
      [
        [24, 16],
        [24, 29],
      ],
    ],
    arms: [
      [
        [24, 16.5],
        [25.5, 10],
        [26.5, 4],
      ],
    ],
    legs: [
      [
        [24, 29],
        [31.5, 35],
        [34, 44.5],
      ],
      [
        [24, 29],
        [17.5, 37],
        [10.5, 44],
      ],
    ],
  },
  jump: {
    view: "side",
    head: [15.5, 6],
    torso: [
      [
        [15.5, 11],
        [14.5, 24],
      ],
    ],
    arms: [
      [
        [15.5, 12],
        [21.5, 15.5],
        [27, 12],
      ],
    ],
    legs: [
      [
        [14.5, 24],
        [22.5, 27],
        [18, 34],
      ],
    ],
    props: ["M2 45H29", "M29 45V34.5H45V45"],
  },
  run: {
    view: "side",
    head: [26, 7],
    torso: [
      [
        [25, 12],
        [23, 25],
      ],
    ],
    arms: [
      [
        [25, 13],
        [31, 17.5],
        [35, 12.5],
      ],
      [
        [25, 13],
        [19.5, 18],
        [16, 23],
      ],
    ],
    legs: [
      [
        [23, 25],
        [30.5, 30.5],
        [28.5, 40],
      ],
      [
        [23, 25],
        [18, 33],
        [10, 34.5],
      ],
    ],
  },
  bike: {
    view: "side",
    head: [31.5, 10],
    torso: [
      [
        [28, 14.5],
        [18.5, 26],
      ],
    ],
    arms: [
      [
        [28, 15],
        [31, 20.5],
        [33.5, 21.5],
      ],
    ],
    legs: [
      [
        [18.5, 26],
        [27, 30.5],
        [25, 39],
      ],
      [
        [18.5, 26],
        [21.5, 34],
        [16.5, 38.5],
      ],
    ],
    props: ["M11 45H38", "M15 45L19 28.5", "M14.5 28H23", "M32 45L33 21H36.5"],
  },
  rower: {
    view: "side",
    head: [12.5, 18],
    torso: [
      [
        [13, 23.5],
        [14, 37.5],
      ],
    ],
    arms: [
      [
        [13, 24.5],
        [20, 27.5],
        [27, 29.5],
      ],
    ],
    legs: [
      [
        [14, 37.5],
        [25, 29.5],
        [36.5, 38],
      ],
    ],
    props: ["M3 41.5H45", "M39 31V41.5", "M10 39H19"],
  },
  foam_roll: {
    view: "side",
    head: [7, 26.5],
    torso: [
      [
        [10, 31],
        [22.5, 33],
      ],
    ],
    arms: [
      [
        [10.5, 31.5],
        [8.5, 37.5],
        [6, 43.5],
      ],
    ],
    legs: [
      [
        [22.5, 33],
        [31.5, 34],
        [41.5, 41.5],
      ],
    ],
    props: [FLOOR],
    circles: [[28, 40, 4.2]],
  },
  stretch_seated: {
    view: "side",
    head: [29.5, 27],
    torso: [
      [
        [25.5, 30.5],
        [13.5, 41.5],
      ],
    ],
    arms: [
      [
        [25.5, 31],
        [32, 35.5],
        [38.5, 40],
      ],
    ],
    legs: [
      [
        [13.5, 41.5],
        [26, 42],
        [39.5, 42],
      ],
    ],
    props: [FLOOR],
  },
  stretch_standing: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [30, 14],
        [22.5, 17],
        [14, 16.5],
      ],
      [
        [18, 14],
        [18, 21.5],
        [22, 17.5],
      ],
    ],
    legs: FRONT_LEGS,
  },
  muscles: {
    view: "front",
    head: [24, 8.5],
    torso: FRONT_TORSO,
    arms: [
      [
        [18, 14],
        [15.5, 21],
        [14, 28],
      ],
      [
        [30, 14],
        [32.5, 21],
        [34, 28],
      ],
    ],
    legs: FRONT_LEGS,
  },
};
