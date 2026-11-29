// Draws the tree guide icons from simple shapes: 64x64, 1.5 stroke, round caps and joins, one
// line colour and one accent colour, both from CSS variables. The accent marks the feature the
// card tells you to look for. Run `npm run draw:trees` after changing anything here.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type P = [number, number];
const OUT = join(import.meta.dirname, '..', 'src', 'icons', 'trees');
const f = (n: number) => Math.round(n * 10) / 10;

const A = 'class="a"'; // accent stroke
const AF = 'class="af"'; // accent fill

function svg(body: string[]): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" ` +
    `stroke="var(--icon-line)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">` +
    `<style>.a{stroke:var(--icon-accent)}.af{fill:var(--icon-accent);stroke:var(--icon-accent)}</style>` +
    body.join('') +
    `</svg>`
  );
}

const path = (d: string, cls = '') => `<path ${cls} d="${d}"/>`;
const line = (a: P, b: P, cls = '') => path(`M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`, cls);
const circle = (c: P, r: number, cls = '') =>
  `<circle ${cls} cx="${f(c[0])}" cy="${f(c[1])}" r="${f(r)}"/>`;
const ellipse = (c: P, rx: number, ry: number, rot = 0, cls = '') =>
  `<ellipse ${cls} cx="${f(c[0])}" cy="${f(c[1])}" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${f(rot)} ${f(c[0])} ${f(c[1])})"/>`;

// Closed smooth curve through points (Catmull-Rom turned into cubic Béziers).
function smooth(pts: P[], closed = true): string {
  const n = pts.length;
  const at = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1: P = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: P = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}

const poly = (pts: P[], closed = true) =>
  'M' + pts.map((p) => `${f(p[0])} ${f(p[1])}`).join('L') + (closed ? 'Z' : '');

// A leaf blade from base to tip; `edge` shapes the outline (lobes or teeth).
function blade(
  base: P,
  tip: P,
  width: number,
  edge: (t: number) => number = () => 1,
  steps = 40,
  heart = 0,
): P[] {
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const side = (s: number) => {
    const pts: P[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      let w = width * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.75) * edge(t);
      if (heart && t < 0.25) w += heart * (0.25 - t) * 4 * Math.sin(Math.PI * t * 4);
      const along = t * len - (heart && t < 0.15 ? heart * 0.6 * (0.15 - t) * 6 : 0);
      pts.push([base[0] + ux * along + nx * w * s, base[1] + uy * along + ny * w * s]);
    }
    return pts;
  };
  const right = side(1);
  const left = side(-1).reverse();
  return [...right, ...left.slice(1, -1)];
}

function veins(base: P, tip: P, pairs: number, spread: number, cls = ''): string[] {
  const out = [line(base, tip, cls)];
  for (let i = 1; i <= pairs; i++) {
    const t = i / (pairs + 1);
    const m: P = [base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t];
    const w = spread * Math.sin(Math.PI * t);
    out.push(line(m, [m[0] + w, m[1] - w * 0.55], cls), line(m, [m[0] - w, m[1] - w * 0.55], cls));
  }
  return out;
}

// Palmate outline around a centre: `lobes` lobes spread over the circle except a gap for the
// stalk; `sharp` > 1 gives pointed tips, < 1 rounded ones.
function palm(
  c: P,
  r: number,
  lobes: number,
  depth: number,
  sharp: number,
  teeth = 0,
  open = 70,
): P[] {
  const pts: P[] = [];
  const start = ((90 + open / 2) * Math.PI) / 180;
  const sweep = ((360 - open) * Math.PI) / 180;
  const n = 200;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = start + sweep * u;
    const phase = Math.abs(Math.sin(Math.PI * lobes * u));
    let rr = r * (1 - depth + depth * Math.pow(phase, sharp));
    // the two lowest lobes are smaller on maples and planes
    const edge = Math.min(u, 1 - u) * lobes;
    if (edge < 1) rr *= 0.72 + 0.28 * edge;
    if (teeth) rr *= 1 + 0.02 * Math.sin(i * teeth * 0.35);
    pts.push([c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a)]);
  }
  return pts;
}

function trunkBark(inner: string[], edgeCls = ''): string[] {
  return [
    path('M18 6C17 24 17 40 18 58', edgeCls),
    path('M46 6C47 24 47 40 46 58', edgeCls),
    ...inner,
  ];
}

function crown(c: P, rx: number, ry: number, bumps: number, seed: number, cls = ''): string {
  const pts: P[] = [];
  for (let i = 0; i < bumps; i++) {
    const a = (i / bumps) * Math.PI * 2;
    const k = 1 + 0.07 * Math.sin(seed + i * 2.3);
    pts.push([c[0] + Math.cos(a) * rx * k, c[1] + Math.sin(a) * ry * k]);
  }
  return path(smooth(pts), cls);
}

const ground = line([10, 59], [54, 59]);

// Small reusable drawings
const acorn = (c: P, cls = '') => [
  ellipse([c[0], c[1] + 3], 3.2, 4.4, 0, cls),
  path(`M${c[0] - 4} ${c[1]}Q${c[0]} ${c[1] - 4} ${c[0] + 4} ${c[1]}Z`, cls),
];

const samara = (c: P, angle: number, cls = '') => {
  const a = (angle * Math.PI) / 180;
  const wing = (side: number) => {
    const tip: P = [c[0] + side * Math.sin(a) * 24, c[1] - Math.cos(a) * 24];
    return path(smooth(blade(c, tip, 5, (t) => 0.5 + t * 0.7, 24)), cls);
  };
  return [wing(1), wing(-1), circle(c, 3, cls), line(c, [c[0], c[1] + 10])];
};

function pinnate(pairs: number, leaflet: (b: P, t: P) => string[]): string[] {
  const out = [line([32, 60], [32, 6])];
  for (let i = 0; i < pairs; i++) {
    const y = 48 - i * (38 / pairs);
    out.push(...leaflet([32, y], [44, y - 7]), ...leaflet([32, y], [20, y - 7]));
  }
  out.push(...leaflet([32, 10], [32, 2]));
  return out;
}

const lanceLeaf = (b: P, t: P, toothed = false) => [
  path(
    smooth(blade(b, t, 3, toothed ? (x) => 1 + 0.18 * Math.abs(Math.sin(x * 22)) : undefined, 18)),
  ),
];

function needleTwig(count: number, len: number, flat: boolean, cls = ''): string[] {
  const out = [line([12, 58], [52, 8])];
  for (let i = 0; i < count; i++) {
    const t = 0.06 + (i / count) * 0.9;
    const p: P = [12 + 40 * t, 58 - 50 * t];
    for (const s of flat ? [1, -1] : [1, -1, 0.4]) {
      const ang = Math.atan2(-50, 40) + s * (flat ? 1.45 : 1.1);
      const q: P = [p[0] + Math.cos(ang) * len, p[1] + Math.sin(ang) * len];
      out.push(line(p, q, cls));
    }
  }
  return out;
}

type Icons = Record<'leaf' | 'silhouette' | 'bark' | 'fruit' | 'bud', string[]>;

const budPair = (y: number, cls = '', big = 3) => [
  ellipse([26, y], big * 0.8, big * 1.5, -40, cls),
  ellipse([38, y], big * 0.8, big * 1.5, 40, cls),
];

const T: Record<string, Icons> = {
  'tilia-cordata': {
    leaf: [
      path(smooth(blade([32, 46], [32, 7], 21, () => 1, 40, 10))),
      line([32, 46], [32, 60]),
      ...veins([32, 46], [32, 12], 3, 13),
      circle([32, 37], 1.6, AF),
      circle([32, 28.5], 1.6, AF),
      circle([32, 20], 1.6, AF),
    ],
    silhouette: [
      crown([32, 26], 18, 20, 9, 1),
      line([30, 46], [30, 59]),
      line([34, 46], [34, 59]),
      ground,
    ],
    bark: trunkBark([
      path('M24 8C25 22 23 36 24 56'),
      path('M32 6C33 20 31 38 32 58'),
      path('M40 8C41 24 39 40 40 56'),
      line([24, 20], [32, 22]),
      line([32, 40], [40, 42]),
    ]),
    fruit: [
      path(smooth(blade([34, 54], [44, 10], 5, () => 1, 20))),
      line([36, 34], [24, 40]),
      line([24, 40], [18, 50]),
      line([24, 40], [26, 52]),
      line([24, 40], [32, 50]),
      circle([18, 52], 2.3),
      circle([26, 54], 2.3),
      circle([32, 52], 2.3),
    ],
    bud: [
      line([20, 60], [44, 4]),
      ellipse([27, 42], 3, 5, 25, A),
      ellipse([39, 20], 3, 5, -10, A),
      line([30, 36], [33, 38]),
    ],
  },
  'quercus-robur': {
    leaf: [
      path(
        smooth(
          blade(
            [32, 54],
            [32, 6],
            15,
            (t) => 0.62 + 0.38 * Math.abs(Math.sin(t * Math.PI * 5)),
            60,
            4,
          ),
        ),
      ),
      line([32, 54], [32, 57], A),
      line([32, 54], [32, 10]),
    ],
    silhouette: [
      crown([32, 25], 24, 17, 11, 3),
      path('M30 40L29 59M34 40L35 59M31 44L22 36M33 44L42 34'),
      ground,
    ],
    bark: trunkBark([
      path('M22 8L23 18L21 30L23 44L22 56'),
      path('M28 6L29 20L27 34L29 48L28 58'),
      path('M35 6L34 18L36 32L34 46L35 58'),
      path('M41 8L42 22L40 36L42 50L41 56'),
      line([23, 18], [29, 20]),
      line([34, 32], [40, 36]),
    ]),
    fruit: [
      path('M32 4C32 14 34 22 32 32', A),
      path('M32 32L24 40M32 32L40 40', A),
      ...acorn([24, 42]),
      ...acorn([40, 42]),
    ],
    bud: [
      line([32, 60], [32, 16]),
      ellipse([32, 12], 2.6, 4.4),
      ellipse([27, 15], 2.2, 3.6, -30),
      ellipse([37, 15], 2.2, 3.6, 30),
      ellipse([32, 36], 2.2, 3.6, 30),
    ],
  },
  'quercus-petraea': {
    leaf: [
      path(
        smooth(
          blade(
            [32, 46],
            [32, 5],
            14,
            (t) => 0.7 + 0.3 * Math.abs(Math.sin(t * Math.PI * 5.5)),
            60,
          ),
        ),
      ),
      line([32, 46], [32, 60], A),
      line([32, 46], [32, 9]),
    ],
    silhouette: [crown([32, 24], 20, 18, 10, 5), path('M30 40L30 59M34 40L34 59'), ground],
    bark: trunkBark([
      path('M23 8L24 22L22 36L24 50L23 56'),
      path('M30 6L31 20L29 36L31 50L30 58'),
      path('M37 6L36 20L38 34L36 50L37 58'),
      path('M42 10L43 26L41 42L42 54'),
    ]),
    fruit: [
      line([32, 60], [32, 20]),
      ...acorn([27, 22], A),
      ...acorn([37, 22], A),
      ...acorn([32, 12], A),
    ],
    bud: [
      line([32, 60], [32, 16]),
      ellipse([32, 12], 2.6, 4.4),
      ellipse([27, 15], 2.2, 3.6, -30),
      ellipse([37, 15], 2.2, 3.6, 30),
    ],
  },
  'fagus-sylvatica': {
    leaf: [
      path(smooth(blade([32, 54], [32, 6], 14, (t) => 1 + 0.05 * Math.sin(t * 50), 40))),
      line([32, 54], [32, 60]),
      ...veins([32, 54], [32, 9], 7, 11),
    ],
    silhouette: [crown([32, 26], 23, 20, 12, 2), path('M30 44L30 59M34 44L34 59'), ground],
    bark: trunkBark([path('M28 18C30 19 32 19 34 18'), path('M30 38C32 39 34 39 36 38')], A),
    fruit: [
      path('M24 52L22 30L32 22L42 30L40 52Z'),
      path('M22 30L18 26M24 38L19 38M26 46L21 48M42 30L46 26M40 38L45 38M38 46L43 48M32 22L32 17'),
      path('M28 50L32 32L36 50'),
    ],
    bud: [
      line([18, 60], [46, 4]),
      ellipse([27, 36], 1.8, 9, 30, A),
      ellipse([42, 14], 1.8, 9, 25, A),
    ],
  },
  'acer-platanoides': {
    leaf: [
      path(smooth(palm([32, 36], 25, 5, 0.5, 2.5, 0, 50))),
      line([32, 36], [32, 62]),
      line([32, 36], [32, 13]),
      line([32, 36], [12, 26]),
      line([32, 36], [52, 26]),
      path('M32 60c-1.6 2-0.4 3.4 0 3.4s1.6-1.4 0-3.4Z', AF),
    ],
    silhouette: [crown([32, 25], 21, 19, 10, 4), path('M30 42L30 59M34 42L34 59'), ground],
    bark: trunkBark([
      path('M24 8L24 56M30 6L30 58M36 6L36 58M42 8L42 56'),
      line([24, 30], [30, 28]),
      line([36, 18], [42, 20]),
    ]),
    fruit: samara([32, 40], 75),
    bud: [line([32, 60], [32, 16]), ellipse([32, 11], 2.8, 5, 0, A), ...budPair(36, A, 2.6)],
  },
  'acer-pseudoplatanus': {
    leaf: [
      path(smooth(palm([32, 36], 24, 5, 0.32, 0.8, 22, 50))),
      line([32, 36], [32, 62]),
      line([32, 36], [32, 14]),
      line([32, 36], [13, 27]),
      line([32, 36], [51, 27]),
    ],
    silhouette: [crown([32, 24], 22, 19, 10, 6), path('M30 41L30 59M34 41L34 59'), ground],
    bark: trunkBark([
      path('M22 12h8v10h-8zM34 26h9v8h-9zM24 40h7v11h-7z', A),
      line([36, 10], [38, 18]),
    ]),
    fruit: samara([32, 40], 35),
    bud: [
      line([32, 60], [32, 16]),
      ellipse([32, 11], 3, 5, 0, A),
      ...budPair(36, A, 2.8),
      path('M27 42q5 4 10 0'),
    ],
  },
  'betula-pendula': {
    leaf: [
      path(
        poly(
          [
            [32, 56],
            [18, 34],
            [32, 6],
            [46, 34],
          ].flatMap((p, i, a) => {
            const q = a[(i + 1) % 4];
            return [
              p as P,
              ...Array.from({ length: 6 }, (_, k) => {
                const t = (k + 1) / 7;
                const o = k % 2 ? 1.3 : -0.2;
                return [p[0] + (q[0] - p[0]) * t + o, p[1] + (q[1] - p[1]) * t] as P;
              }),
            ];
          }),
        ),
      ),
      line([32, 56], [32, 61]),
      line([32, 56], [32, 10]),
    ],
    silhouette: [
      crown([32, 22], 12, 18, 8, 7),
      line([32, 40], [32, 59]),
      path(
        'M22 22C18 30 18 38 19 44M42 22C46 30 46 38 45 44M27 30C25 38 25 44 25 48M37 30C39 38 39 44 39 48',
        A,
      ),
      ground,
    ],
    bark: trunkBark([
      line([22, 12], [30, 12]),
      line([34, 20], [42, 20]),
      line([24, 30], [34, 30]),
      path('M22 44L26 40L30 46L34 40L38 46L42 42M22 52L28 48L34 54L40 48', A),
    ]),
    fruit: [
      line([32, 4], [32, 16]),
      path('M28 16h8v38h-8z'),
      path('M28 22h8M28 28h8M28 34h8M28 40h8M28 46h8'),
    ],
    bud: [
      line([16, 60], [48, 4]),
      ellipse([27, 40], 1.8, 3.6, 30),
      ellipse([39, 20], 1.8, 3.6, 30),
      path('M22 48h2v12h-2z'),
      circle([32, 32], 0.8),
      circle([36, 26], 0.8),
    ],
  },
  'aesculus-hippocastanum': {
    leaf: [
      ...[-75, -50, -25, 0, 25, 50, 75].map((a) => {
        const r = (a * Math.PI) / 180;
        return path(
          smooth(blade([32, 44], [32 + Math.sin(r) * 26, 44 - Math.cos(r) * 26], 5.5, () => 1, 18)),
          A,
        );
      }),
      line([32, 44], [32, 62]),
    ],
    silhouette: [crown([32, 26], 22, 21, 12, 8), path('M30 46L30 59M34 46L34 59'), ground],
    bark: trunkBark([
      path(
        'M22 10l6 4-6 4M30 16l6 4-6 4M36 8l6 4-6 4M24 30l6 4-6 4M34 34l6 4-6 4M22 46l6 4-6 4M32 50l6 4-6 4',
      ),
    ]),
    fruit: [
      circle([32, 34], 16),
      path('M32 18L32 14M46 26L50 24M48 40L52 42M18 26L14 24M16 40L12 42M26 49L24 53M38 49L40 53'),
      circle([32, 34], 7),
      path('M28 31q4-3 8 0'),
    ],
    bud: [
      line([32, 60], [32, 30]),
      ellipse([32, 20], 5, 9, 0, AF),
      path('M24 42q8 6 16 0'),
      circle([26, 44], 0.7),
      circle([29, 45.5], 0.7),
      circle([32, 46], 0.7),
      circle([35, 45.5], 0.7),
      circle([38, 44], 0.7),
    ],
  },
  'platanus-hispanica': {
    leaf: [
      path(smooth(palm([32, 36], 25, 3, 0.4, 1.6, 0, 60))),
      line([32, 36], [32, 62]),
      line([32, 36], [32, 13]),
      line([32, 36], [14, 28]),
      line([32, 36], [50, 28]),
    ],
    silhouette: [
      crown([32, 22], 24, 18, 12, 9),
      path('M30 38L30 59M34 38L34 59M31 42L22 32M33 42L44 32'),
      ground,
    ],
    bark: trunkBark([
      path(
        smooth([
          [22, 10],
          [30, 8],
          [32, 16],
          [24, 20],
        ]),
        A,
      ),
      path(
        smooth([
          [34, 24],
          [43, 26],
          [41, 34],
          [33, 32],
        ]),
        A,
      ),
      path(
        smooth([
          [21, 38],
          [29, 36],
          [30, 46],
          [22, 46],
        ]),
        A,
      ),
      path(
        smooth([
          [33, 46],
          [42, 48],
          [40, 56],
          [34, 54],
        ]),
        A,
      ),
    ]),
    fruit: [
      path('M32 4C30 16 34 24 32 36', A),
      circle([32, 44], 9, A),
      path('M26 40l2 1M32 38v2M38 40l-2 1M26 48l2-1M38 48l-2-1M32 50v2'),
    ],
    bud: [line([32, 60], [32, 10]), path('M27 30l5-12 5 12z'), path('M24 34q8 4 16 0')],
  },
  'fraxinus-excelsior': {
    leaf: pinnate(4, (b, t) => lanceLeaf(b, t, true)),
    silhouette: [
      crown([32, 22], 20, 17, 9, 10),
      path('M31 38L31 59M33 38L33 59M31 42L24 34M33 42L40 32'),
      ground,
    ],
    bark: trunkBark([
      path('M22 8L32 20L42 8M22 24L32 36L42 24M22 40L32 52L42 40M32 20L22 32M32 36L42 48'),
    ]),
    fruit: [
      line([32, 4], [32, 14]),
      ...[-30, -10, 10, 30].map((a) => {
        const r = (a * Math.PI) / 180;
        return path(
          smooth(blade([32, 14], [32 + Math.sin(r) * 30, 14 + Math.cos(r) * 40], 2.8, () => 1, 16)),
        );
      }),
    ],
    bud: [
      line([32, 60], [32, 18]),
      path('M28 18l4-10 4 10z', AF),
      ellipse([25, 38], 2.5, 3, -40, AF),
      ellipse([39, 38], 2.5, 3, 40, AF),
    ],
  },
  'sorbus-aucuparia': {
    leaf: pinnate(5, (b, t) => lanceLeaf(b, t, true)),
    silhouette: [crown([32, 28], 15, 15, 8, 11), path('M31 42L31 59M33 42L33 59'), ground],
    bark: trunkBark([
      line([24, 14], [30, 14]),
      line([34, 26], [40, 26]),
      line([24, 38], [31, 38]),
      line([35, 50], [41, 50]),
    ]),
    fruit: [
      path('M32 4L32 20M32 20L22 30M32 20L42 30M32 20L32 32'),
      ...(
        [
          [20, 33],
          [26, 36],
          [32, 36],
          [38, 36],
          [44, 33],
          [23, 42],
          [30, 44],
          [36, 44],
          [42, 42],
          [26, 50],
          [33, 52],
          [39, 50],
        ] as P[]
      ).map((p) => circle(p, 3, A)),
    ],
    bud: [
      line([24, 60], [36, 8]),
      ellipse([36, 12], 3, 6.5, 12, A),
      ellipse([29, 34], 2.4, 4.4, 30, A),
    ],
  },
  'picea-abies': {
    leaf: [...needleTwig(14, 7, false), path('M44 46h10v10h-10z', A), line([44, 46], [54, 56], A)],
    silhouette: [
      path('M32 4L20 20L25 20L15 34L22 34L10 50L54 50L42 34L49 34L39 20L44 20Z'),
      line([32, 50], [32, 59]),
      ground,
    ],
    bark: trunkBark([
      path(
        'M24 12q4-3 8 0q4-3 8 0M22 22q5-3 10 0q5-3 10 0M24 32q4-3 8 0q4-3 8 0M22 42q5-3 10 0q5-3 10 0M24 52q4-3 8 0q4-3 8 0',
      ),
    ]),
    fruit: [
      line([32, 4], [32, 12], A),
      path(
        smooth([
          [32, 12],
          [40, 24],
          [39, 46],
          [32, 58],
          [25, 46],
          [24, 24],
        ]),
        A,
      ),
      path('M26 22l12 4M25 30l14 4M25 38l14 4M26 46l12 4'),
    ],
    bud: [
      line([32, 60], [32, 20]),
      path('M28 20l4-10 4 10z'),
      ...needleTwig(0, 0, false).slice(1),
      line([32, 40], [24, 34]),
      line([32, 40], [40, 34]),
    ],
  },
  'abies-alba': {
    leaf: [
      ...needleTwig(12, 8, true),
      path('M42 40h14v6h-14z'),
      line([44, 42.2], [54, 42.2], A),
      line([44, 43.8], [54, 43.8], A),
    ],
    silhouette: [
      path('M32 6L22 18L26 18L18 30L24 30L14 46L50 46L40 30L46 30L38 18L42 18Z'),
      line([32, 46], [32, 59]),
      ground,
    ],
    bark: trunkBark([
      ellipse([26, 18], 2, 1.4),
      ellipse([36, 28], 2, 1.4),
      ellipse([28, 42], 2, 1.4),
      ellipse([38, 50], 2, 1.4),
    ]),
    fruit: [
      line([10, 58], [54, 58]),
      path(
        smooth([
          [32, 52],
          [39, 44],
          [38, 22],
          [32, 10],
          [26, 22],
          [25, 44],
        ]),
        A,
      ),
      line([32, 52], [32, 58]),
      path('M27 20l10 3M26 28l12 3M26 36l12 3M27 44l10 3'),
    ],
    bud: [
      line([32, 60], [32, 22]),
      circle([32, 18], 3.8),
      circle([26, 24], 2.6),
      circle([38, 24], 2.6),
    ],
  },
  'pinus-sylvestris': {
    leaf: [
      line([32, 60], [32, 44]),
      path('M30 44h4v4h-4z'),
      path('M31 44C26 30 22 18 18 6', A),
      path('M33 44C38 30 42 18 46 6', A),
    ],
    silhouette: [
      path(
        smooth([
          [14, 18],
          [24, 10],
          [36, 8],
          [50, 14],
          [52, 22],
          [40, 26],
          [24, 26],
        ]),
      ),
      path('M30 26L31 44', A),
      path('M34 26L33 44', A),
      path('M31 44L30 59M33 44L34 59'),
      ground,
    ],
    bark: trunkBark([
      path('M22 8h20M22 16h20', A),
      path('M24 28l8-4 8 4M22 38l10-4 10 4M24 48l8-4 8 4'),
    ]),
    fruit: [
      line([32, 4], [32, 16]),
      path(
        smooth([
          [32, 16],
          [40, 28],
          [38, 46],
          [32, 52],
          [26, 46],
          [24, 28],
        ]),
      ),
      path('M26 26l12 6M38 26l-12 6M25 36l14 6M39 36l-14 6'),
    ],
    bud: [
      line([32, 60], [32, 28]),
      path(
        smooth(
          [
            [32, 6],
            [36, 18],
            [35, 28],
            [29, 28],
            [28, 18],
          ],
          true,
        ),
      ),
      line([32, 40], [22, 30]),
      line([32, 40], [42, 30]),
    ],
  },
  'larix-decidua': {
    leaf: [
      line([12, 58], [52, 8]),
      ...(
        [
          [20, 48],
          [30, 36],
          [40, 23],
        ] as P[]
      ).flatMap((c) => [
        circle(c, 1.4),
        ...Array.from({ length: 9 }, (_, i) => {
          const a = -Math.PI / 2 + (i - 4) * 0.28;
          return line(c, [c[0] + Math.cos(a) * 10, c[1] + Math.sin(a) * 10], A);
        }),
      ]),
    ],
    silhouette: [
      path('M32 6L20 26L24 26L14 44L50 44L40 26L44 26Z'),
      line([32, 44], [32, 59]),
      path('M22 32l-4 4M42 32l4 4M24 40l-3 3M40 40l3 3'),
      ground,
    ],
    bark: trunkBark([
      path(
        'M22 10l10 4 10-4M22 24l10 4 10-4M22 38l10 4 10-4M22 52l10 4 10-4M32 14v10M32 28v10M32 42v10',
      ),
    ]),
    fruit: [
      line([18, 60], [44, 10]),
      path(
        smooth([
          [34, 30],
          [41, 24],
          [42, 14],
          [36, 8],
          [30, 12],
          [29, 22],
        ]),
      ),
      path('M31 14q5 4 10 0M30 20q6 4 11 0'),
    ],
    bud: [
      line([16, 60], [48, 4]),
      circle([24, 46], 2.6, AF),
      circle([32, 32], 2.6, AF),
      circle([40, 18], 2.6, AF),
    ],
  },
  'taxus-baccata': {
    leaf: [...needleTwig(12, 8, true)],
    silhouette: [crown([32, 32], 24, 22, 12, 12), path('M30 52L30 59M34 52L34 59'), ground],
    bark: trunkBark([
      path(
        smooth(
          [
            [22, 10],
            [30, 12],
            [28, 20],
          ],
          false,
        ),
        A,
      ),
      path(
        smooth(
          [
            [34, 22],
            [42, 24],
            [40, 32],
          ],
          false,
        ),
        A,
      ),
      path(
        smooth(
          [
            [22, 34],
            [30, 36],
            [28, 44],
          ],
          false,
        ),
        A,
      ),
      path(
        smooth(
          [
            [34, 44],
            [42, 46],
            [40, 54],
          ],
          false,
        ),
        A,
      ),
    ]),
    fruit: [
      line([32, 4], [32, 20]),
      path('M22 22h20v10c0 10-20 10-20 0z', AF),
      ellipse([32, 30], 4, 5),
      line([32, 22], [32, 26]),
    ],
    bud: [
      line([32, 60], [32, 20]),
      ellipse([32, 16], 3, 4.2),
      ...needleTwig(0, 0, true).slice(1),
      line([32, 40], [22, 36]),
      line([32, 40], [42, 36]),
    ],
  },
};

mkdirSync(OUT, { recursive: true });
let n = 0;
for (const [id, icons] of Object.entries(T)) {
  for (const [kind, body] of Object.entries(icons)) {
    writeFileSync(join(OUT, `${id}-${kind}.svg`), svg(body) + '\n');
    n++;
  }
}
console.log(`${n} icons in src/icons/trees`);
