// Ridge Runner — the valley the course flies through. Everything is a pure function
// of course distance (s, metres) and lateral offset (x, metres), so the ground the
// pilot sees is the same ground the physics stands on. The valley floor is flat
// enough to land on; the walls rise on both sides and the hills roll along the
// course. A river winds down the middle, a road runs beside it, and a small town
// sits near the start.
import { noise1 } from './random.js';

const RIVER_AMP = 260;
const RIVER_WAVELENGTH = 2600;

// Height of the ground (feet) at course distance s and lateral offset x.
export function groundHeight(s, x) {
  const ax = Math.abs(x);
  // Valley walls: gentle near the course, steep beyond 400 m.
  const wall = Math.max(0, ax - 380) / 380;
  const wallHeight = wall * wall * 2600 + Math.max(0, ax - 900) / 900 * 1800;
  // Rolling hills along the course, stronger away from the centre line.
  const hills = noise1(s / 1400) * 900 * Math.min(1, ax / 500 + 0.15);
  // The runway strip and the river bed are flat.
  const runwayFlat = s < 1000 || s > 11000 ? 1 : 0;
  const riverBed = Math.abs(x - riverX(s)) < 60 ? 0.4 : 1;
  return (wallHeight + hills) * (1 - runwayFlat * 0.95) * riverBed;
}

// Lateral position of the river's centre at course distance s.
export function riverX(s) {
  return Math.sin(s / RIVER_WAVELENGTH) * RIVER_AMP + Math.sin(s / 900) * 60;
}

// Lateral position of the road, which follows the river on its east bank.
export function roadX(s) {
  return riverX(s) + 130;
}

// Is this point on the departure/arrival runway? (flat, safe to land on)
export function onRunway(s, x) {
  if (Math.abs(x) >= 22) return false;
  return (s >= 0 && s <= 950) || (s >= 11050 && s <= 12000);
}

// The town: a cluster of small blocks beside the road near the start.
export function townBlocks() {
  const blocks = [];
  for (let i = 0; i < 26; i += 1) {
    const row = Math.floor(i / 6);
    const col = i % 6;
    blocks.push({
      s: 1500 + row * 55 + (col % 2) * 18,
      x: 260 + col * 42,
      w: 26 + ((i * 37) % 14),
      d: 22 + ((i * 53) % 12),
      h: 18 + ((i * 29) % 42),
    });
  }
  return blocks;
}

// Colour of a patch of ground at (s, x): a quilt of fields, with the river and
// the road cut through it. Returns a CSS colour string.
export function groundColour(s, x, palette) {
  const rx = riverX(s);
  if (Math.abs(x - rx) < 46) return palette.river;
  const dx = roadX(s);
  if (Math.abs(x - dx) < 9) return '#3a3a3e';
  // Field cells: 220 m along the course, 180 m across.
  const cellS = Math.floor(s / 220);
  const cellX = Math.floor((x + 2000) / 180);
  const pick = Math.floor(((cellS * 73856093) ^ (cellX * 19349663)) >>> 0) % 3;
  if (pick === 0) return palette.fieldA;
  if (pick === 1) return palette.fieldB;
  return palette.fieldC;
}

// Ridge silhouette height (0..1) for the distant mountains, a function of the
// world direction the pilot is looking at.
export function ridgeHeight(angle) {
  const a = angle * 2.4;
  return 0.25 + 0.45 * noise1(a) + 0.3 * noise1(a * 3.1 + 7);
}
