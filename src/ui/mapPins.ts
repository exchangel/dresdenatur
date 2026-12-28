// pins for places, drawn on a canvas so they follow the theme: a small framed square with a
// glyph for the kind of place, and a check badge once i have been there
import type { Map as MLMap } from 'maplibre-gl';
import type { Place } from '../lib/schema';

export type PinKind = 'rock' | 'water' | 'forest' | 'building' | 'animal';
export const PIN_KINDS: PinKind[] = ['rock', 'water', 'forest', 'building', 'animal'];

// the first tag that says what the place is decides the glyph.
const BY_TAG: [PinKind, string[]][] = [
  ['animal', ['zoo', 'feeding']],
  ['building', ['castle', 'palace', 'vineyards']],
  ['water', ['waterfall', 'boat', 'gorge', 'valley']],
  ['forest', ['forest', 'heath', 'arboretum', 'trees', 'park', 'flowers']],
  ['rock', ['viewpoint', 'summit', 'table_mountain', 'ridge', 'rock_gate', 'rock_needle']],
];

export function pinKind(p: Place): PinKind {
  for (const [kind, tags] of BY_TAG) if (p.tags.some((t) => tags.includes(t))) return kind;
  return 'rock';
}

export const pinId = (kind: PinKind, seen: boolean, picked: boolean) =>
  `pin-${kind}${seen ? '-seen' : ''}${picked ? '-picked' : ''}`;

function glyph(c: CanvasRenderingContext2D, kind: PinKind, x: number, y: number, s: number) {
  c.beginPath();
  switch (kind) {
    case 'rock':
      c.moveTo(x - s, y + s * 0.7);
      c.lineTo(x - s * 0.2, y - s * 0.8);
      c.lineTo(x + s * 0.25, y - s * 0.1);
      c.lineTo(x + s * 0.5, y - s * 0.45);
      c.lineTo(x + s, y + s * 0.7);
      c.closePath();
      c.fill();
      return;
    case 'water':
      for (const dy of [-0.35, 0.35]) {
        c.moveTo(x - s, y + dy * s);
        c.bezierCurveTo(
          x - s * 0.5,
          y + (dy - 0.5) * s,
          x,
          y + (dy + 0.5) * s,
          x + s * 0.5,
          y + dy * s,
        );
        c.quadraticCurveTo(x + s * 0.75, y + (dy - 0.25) * s, x + s, y + dy * s);
      }
      c.stroke();
      return;
    case 'forest':
      c.moveTo(x, y - s);
      c.lineTo(x + s * 0.75, y + s * 0.45);
      c.lineTo(x - s * 0.75, y + s * 0.45);
      c.closePath();
      c.fill();
      c.fillRect(x - s * 0.15, y + s * 0.4, s * 0.3, s * 0.55);
      return;
    case 'building':
      c.moveTo(x - s * 0.85, y - s * 0.1);
      c.lineTo(x, y - s * 0.9);
      c.lineTo(x + s * 0.85, y - s * 0.1);
      c.closePath();
      c.fill();
      c.fillRect(x - s * 0.6, y - s * 0.15, s * 1.2, s * 1.05);
      return;
    case 'animal':
      c.arc(x, y + s * 0.35, s * 0.45, 0, Math.PI * 2);
      for (const [dx, dy] of [
        [-0.7, -0.2],
        [-0.25, -0.75],
        [0.25, -0.75],
        [0.7, -0.2],
      ]) {
        c.moveTo(x + dx * s + s * 0.22, y + dy * s);
        c.arc(x + dx * s, y + dy * s, s * 0.22, 0, Math.PI * 2);
      }
      c.fill();
      return;
  }
}

function draw(
  kind: PinKind,
  seen: boolean,
  picked: boolean,
  colors: { fill: string; picked: string; line: string; badge: string },
  ratio: number,
) {
  const scale = (picked ? 1.2 : 1) * ratio;
  const w = Math.round(30 * scale);
  const h = Math.round(36 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  // a square with a short point at the bottom
  c.beginPath();
  c.roundRect(3, 3, 24, 24, 5);
  c.moveTo(11, 27);
  c.lineTo(15, 34);
  c.lineTo(19, 27);
  c.fillStyle = picked ? colors.picked : colors.fill;
  c.strokeStyle = colors.line;
  c.lineWidth = 2;
  c.lineJoin = 'round';
  c.stroke();
  c.fill();
  c.fillStyle = colors.line;
  c.lineWidth = 1.8;
  c.lineCap = 'round';
  glyph(c, kind, 15, 15, 6.5);
  if (seen) {
    c.beginPath();
    c.arc(24, 6, 5.5, 0, Math.PI * 2);
    c.fillStyle = colors.badge;
    c.fill();
    c.lineWidth = 1.5;
    c.stroke();
    c.beginPath();
    c.moveTo(21.5, 6);
    c.lineTo(23.5, 8);
    c.lineTo(26.8, 4);
    c.stroke();
  }
  return { width: w, height: h, data: new Uint8Array(c.getImageData(0, 0, w, h).data.buffer) };
}

// adds (or, after a theme change, replaces) every pin image on the map.
export function addPins(
  m: MLMap,
  colors: { fill: string; picked: string; line: string; badge: string },
) {
  const ratio = Math.min(3, Math.max(1, Math.round(window.devicePixelRatio || 1)));
  for (const kind of PIN_KINDS)
    for (const seen of [false, true])
      for (const picked of [false, true]) {
        const id = pinId(kind, seen, picked);
        const img = draw(kind, seen, picked, colors, ratio);
        if (m.hasImage(id)) m.updateImage(id, img);
        else m.addImage(id, img, { pixelRatio: ratio });
      }
}
