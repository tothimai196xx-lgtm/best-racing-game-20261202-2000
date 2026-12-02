// The three circuits of Basalt Tide Grand Prix. Each circuit is a closed loop of
// control points on a basalt coastline at dusk; the code samples a smooth
// Catmull-Rom spline through them, measures distance along it, and marks the
// corners, the coastal gust zones and the lap checkpoints on it.
//
// A sampled circuit point carries: x, y, the tangent angle, the distance along
// the loop from the start line (s), and the local curvature (1/px, signed).
// Lap and sector timing read `s` only: a lap counts when the start line is
// crossed after every checkpoint gate has been passed, so cutting a corner
// can never steal a lap.

/** How many spline samples per control-point segment. */
const SAMPLES_PER_SEGMENT = 24;

/** Half the drivable width of the road, in world px. */
export const TRACK_HALF_WIDTH = 62;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function sampleLoop(controlPoints) {
  const points = [];
  const n = controlPoints.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT);
      points.push({ x, y, angle: 0, s: 0, curvature: 0 });
    }
  }
  // Distance along the loop and tangent angle at every sample.
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    a.angle = Math.atan2(dy, dx);
    a.seg = Math.hypot(dx, dy);
    a.s = total;
    total += a.seg;
  }
  // Signed curvature from the change in tangent angle over the local segment.
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i - 1 + points.length) % points.length];
    const next = points[(i + 1) % points.length];
    let dAngle = next.angle - prev.angle;
    while (dAngle > Math.PI) dAngle -= 2 * Math.PI;
    while (dAngle < -Math.PI) dAngle += 2 * Math.PI;
    points[i].curvature = dAngle / Math.max(1, prev.seg + next.seg);
  }
  return { points, length: total };
}

export const CIRCUITS = [
  {
    id: 'cliffside',
    name: 'CLIFFSIDE CIRCUIT',
    tagline: 'Basalt cliffs, sea spray, long straight.',
    // World 2600 x 1700. Start/finish on the bottom straight.
    control: [
      [500, 1180], [1050, 1300], [1650, 1280], [2080, 1050], [2150, 700],
      [1900, 430], [1450, 380], [1150, 560], [950, 420], [600, 420],
      [380, 650], [360, 950],
    ],
    // Progress fractions (0..1) where the coastal wind gusts across the road.
    gusts: [
      { from: 0.18, to: 0.30, dir: -1 },
      { from: 0.62, to: 0.74, dir: 1 },
    ],
    difficulty: 'Balanced',
  },
  {
    id: 'harbor',
    name: 'HARBOR LOOP',
    tagline: 'Tight hairpins — brake early.',
    control: [
      [500, 1250], [900, 1320], [1250, 1150], [1500, 1300], [1900, 1250],
      [2150, 950], [1950, 650], [2100, 380], [1700, 330], [1450, 550],
      [1100, 330], [750, 380], [620, 700], [400, 850],
    ],
    gusts: [
      { from: 0.38, to: 0.50, dir: 1 },
      { from: 0.80, to: 0.90, dir: -1 },
    ],
    difficulty: 'Technical',
  },
  {
    id: 'ridge',
    name: 'DUSK RIDGE CIRCUIT',
    tagline: 'Fast sweepers, shore plunge.',
    control: [
      [420, 1000], [700, 1330], [1200, 1350], [1700, 1200], [2100, 1250],
      [2250, 850], [2000, 520], [1550, 420], [1100, 480], [800, 700],
    ],
    gusts: [
      { from: 0.08, to: 0.20, dir: -1 },
      { from: 0.52, to: 0.66, dir: 1 },
    ],
    difficulty: 'Fast',
  },
];

/** Build a sampled circuit (points + length) from a circuit definition. */
export function buildCircuit(definition) {
  const { points, length } = sampleLoop(definition.control);
  return { ...definition, points, length };
}

/** The nearest sampled point to (x, y): index, distance along the loop, lateral offset. */
export function nearestOnTrack(circuit, x, y, hintIndex = 0) {
  // Walk outward from the hint so a car moving at speed stays locked to its own
  // stretch of road instead of snapping to a nearby parallel straight.
  const points = circuit.points;
  const n = points.length;
  let best = hintIndex;
  let bestDist = Infinity;
  const span = 40;
  for (let d = -span; d <= span; d += 1) {
    const i = (hintIndex + d + n * 2) % n;
    const p = points[i];
    const dist = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  // If the hint has drifted far (a respawn, a big crash), fall back to a full scan.
  if (bestDist > 220 * 220) {
    for (let i = 0; i < n; i += 1) {
      const p = points[i];
      const dist = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  }
  const p = points[best];
  const nx = Math.cos(p.angle + Math.PI / 2);
  const ny = Math.sin(p.angle + Math.PI / 2);
  const lateral = (x - p.x) * nx + (y - p.y) * ny;
  return { index: best, s: p.s, lateral, distance: Math.sqrt(bestDist), point: p };
}

/** Interpolated point at distance `s` along the loop (wraps). */
export function pointAt(circuit, s) {
  const points = circuit.points;
  const n = points.length;
  const wrapped = ((s % circuit.length) + circuit.length) % circuit.length;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = points[lo];
  const b = points[(lo + 1) % n];
  const seg = b.s > a.s ? b.s - a.s : circuit.length - a.s + b.s;
  const t = seg > 0 ? (wrapped - a.s) / seg : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle,
    curvature: a.curvature,
    s: wrapped,
  };
}

/** Is progress `s` inside a coastal gust zone? Returns the gust (or null). */
export function gustAt(circuit, s) {
  const f = ((s / circuit.length) % 1 + 1) % 1;
  for (const g of circuit.gusts) {
    if (f >= g.from && f <= g.to) return g;
  }
  return null;
}

/** Distance to the next gust zone ahead of progress `s`, in px along the loop. */
export function distanceToGust(circuit, s) {
  const f = ((s / circuit.length) % 1 + 1) % 1;
  let best = Infinity;
  for (const g of circuit.gusts) {
    const d = (g.from - f + 1) % 1;
    best = Math.min(best, d * circuit.length);
  }
  return best;
}
