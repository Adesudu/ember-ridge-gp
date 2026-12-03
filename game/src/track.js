// track.js — the Ember Ridge circuit: a closed-loop spline, its geometry,
// checkpoints and the off-track test. Everything here is pure math, no DOM.

// Control points of the circuit (world units, y grows downwards). The loop
// reads like a real club circuit: a long start straight, a kink, a fast
// right-hander, a tight hairpin at the top, an S-section, then a sweeping
// carousel back onto the straight.
export const CONTROL_POINTS = [
  [300, 1420], [900, 1460], [1500, 1410], [1980, 1290],
  [2210, 1040], [2160, 700], [1860, 430], [1400, 370],
  [1090, 540], [900, 860], [640, 700], [400, 560],
  [250, 900], [330, 1220],
];

export const TRACK_WIDTH = 96;
export const HALF_WIDTH = TRACK_WIDTH / 2;
export const LAP_COUNT = 3;
export const GATE_COUNT = 8;

// Small deterministic RNG (mulberry32) for trackside decoration.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Catmull-Rom spline through the control points, closed loop, sampled
// evenly. Returns { points, length } where points[i] = { x, y, angle,
// curve } — angle is the tangent heading, curve is signed curvature.
export function buildTrackSamples(step = 7) {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segs = 24;
    for (let j = 0; j < segs; j++) {
      const t = j / segs;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      raw.push({ x, y });
    }
  }
  // Resample to even spacing so "progress" maps linearly to distance.
  const dense = [];
  let total = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    dense.push({ x: a.x, y: a.y, seg: d });
    total += d;
  }
  const count = Math.max(64, Math.round(total / step));
  const points = [];
  let acc = 0;
  let idx = 0;
  let segStart = 0;
  for (let i = 0; i < count; i++) {
    const target = (i / count) * total;
    while (acc + dense[idx].seg < target) {
      acc += dense[idx].seg;
      idx = (idx + 1) % dense.length;
    }
    const a = dense[idx];
    const b = dense[(idx + 1) % dense.length];
    const f = a.seg === 0 ? 0 : (target - acc) / a.seg;
    points.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    segStart = target;
  }
  void segStart;
  for (let i = 0; i < points.length; i++) {
    const a = points[(i - 1 + points.length) % points.length];
    const b = points[(i + 1) % points.length];
    const p = points[i];
    p.angle = Math.atan2(b.y - a.y, b.x - a.x);
    const a1 = Math.atan2(p.y - a.y, p.x - a.x);
    const a2 = Math.atan2(b.y - p.y, b.x - p.x);
    let d = a2 - a1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    p.curve = d;
  }
  return { points, length: total };
}

// Nearest sample index to (x, y), searching around a hint index first
// (cars move continuously, so the hint is almost always right) and falling
// back to a full scan when the hint is stale.
export function nearestSample(track, x, y, hint = 0) {
  const pts = track.points;
  const n = pts.length;
  let best = hint;
  let bestD = Infinity;
  const window = 48;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  // If the best in-window point is far away, the hint was wrong: full scan.
  if (bestD > 120 * 120) {
    for (let i = 0; i < n; i++) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Signed lateral offset from the centreline at a sample: positive is left.
export function lateralOffset(track, sampleIndex, x, y) {
  const p = track.points[sampleIndex];
  const dx = x - p.x;
  const dy = y - p.y;
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return dx * nx + dy * ny;
}

// Where the start/finish line sits: sample 0, right on the long straight.
export function startPose(track, laneOffset = 0, back = 0) {
  const n = track.points.length;
  const i = (((-back) % n) + n) % n;
  const p = track.points[i];
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * laneOffset, y: p.y + ny * laneOffset, angle: p.angle };
}

// Trackside decoration: rocks, cacti and tyre stacks placed off the road,
// kept clear of the asphalt. Deterministic from the seed.
export function buildDecor(track, seed = 20261202) {
  const rand = mulberry32(seed);
  const decor = [];
  const kinds = ['rock', 'cactus', 'tyres', 'rock', 'cactus', 'bush'];
  for (let t = 0; t < 260; t++) {
    const x = 60 + rand() * 2360;
    const y = 180 + rand() * 1420;
    const { dist } = nearestSample(track, x, y, 0);
    if (dist < HALF_WIDTH + 46) continue;
    decor.push({
      kind: kinds[Math.floor(rand() * kinds.length)],
      x, y,
      s: 0.7 + rand() * 0.9,
      r: rand() * Math.PI * 2,
    });
  }
  return decor;
}

// Minimap: the centreline scaled into a box.
export function minimapPoints(track, w, h, pad = 8) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of track.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const s = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
  const ox = pad + (w - pad * 2 - (maxX - minX) * s) / 2 - minX * s;
  const oy = pad + (h - pad * 2 - (maxY - minY) * s) / 2 - minY * s;
  return track.points.map((p) => ({ x: p.x * s + ox, y: p.y * s + oy }));
}
