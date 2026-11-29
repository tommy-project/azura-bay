// Azura Bay city layout: six districts, a lagoon, a causeway, streets,
// buildings, palms and neon signs. All positions are deterministic from a
// single seed. Coordinates: x east, z south, y up, ground y = 0.
// The map spans x [-520, 520], z [-520, 520].
import { makeRng } from './rng.js';

export const DISTRICTS = ['Neon Row', 'Reedwater', 'Amberfield', 'Rust Harbour', 'Pelican Keys', 'Hawk Ridge'];

// District palettes: [base building colours, trim colour, window warmth].
export const PALETTES = {
  'Neon Row': { base: [[0.72, 0.60, 0.48], [0.62, 0.45, 0.38], [0.80, 0.72, 0.60]], trim: [0.95, 0.35, 0.55], hMin: 26, hMax: 62 },
  'Reedwater': { base: [[0.62, 0.72, 0.70], [0.75, 0.78, 0.70], [0.85, 0.82, 0.72]], trim: [0.35, 0.65, 0.70], hMin: 10, hMax: 22 },
  'Amberfield': { base: [[0.78, 0.62, 0.42], [0.72, 0.52, 0.38], [0.85, 0.75, 0.60]], trim: [0.85, 0.55, 0.25], hMin: 8, hMax: 16 },
  'Rust Harbour': { base: [[0.45, 0.38, 0.34], [0.55, 0.42, 0.32], [0.38, 0.40, 0.42]], trim: [0.90, 0.55, 0.20], hMin: 8, hMax: 18 },
  'Pelican Keys': { base: [[0.88, 0.86, 0.80], [0.80, 0.84, 0.82], [0.92, 0.88, 0.78]], trim: [0.25, 0.70, 0.75], hMin: 10, hMax: 26 },
  'Hawk Ridge': { base: [[0.50, 0.48, 0.44], [0.58, 0.52, 0.46], [0.42, 0.40, 0.38]], trim: [0.70, 0.60, 0.40], hMin: 8, hMax: 16 },
};

// Which district a point is in. Tiles the whole map with no gaps.
export function districtAt(x, z) {
  if (z >= 160) return x >= 160 ? 'Pelican Keys' : 'Hawk Ridge';
  if (z <= -160) {
    if (x <= -160) return 'Amberfield';
    if (x >= 160) return 'Rust Harbour';
    return x < 0 ? 'Amberfield' : 'Rust Harbour';
  }
  if (x <= -160) return 'Reedwater';
  if (x >= 160) return 'Rust Harbour';
  return 'Neon Row';
}

// The lagoon: water in the south-east. The causeway (z ~ 330) and the keys
// island (east end) are land inside it.
export function isOnCauseway(x, z) { return z > 318 && z < 342 && x >= 150 && x <= 520; }
export function isOnKeysIsland(x, z) { return x >= 430 && x <= 520 && z >= 280 && z <= 380; }
export function isWater(x, z) {
  if (x < 180 || z < 180 || x > 520 || z > 520) return false;
  if (isOnCauseway(x, z)) return false;
  if (isOnKeysIsland(x, z)) return false;
  return true;
}
export function isLand(x, z) { return !isWater(x, z); }

const ROAD_X = [-480, -400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400, 480];
const ROAD_Z = [-480, -400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400, 480];
export const ROAD_HALF = 7; // half-width of a road

// Build the road network as segments, clipped to land (the causeway crosses water).
function buildRoads() {
  const roads = [];
  // North-south roads (along z) at each ROAD_X.
  for (const x of ROAD_X) {
    // A north-south road is broken by the lagoon when x > 180.
    if (x > 180) { roads.push({ x0: x, z0: -500, x1: x, z1: 170, w: 14 }); continue; }
    roads.push({ x0: x, z0: -500, x1: x, z1: 500, w: 14 });
  }
  // East-west roads (along x) at each ROAD_Z.
  for (const z of ROAD_Z) {
    if (z > 180) { roads.push({ x0: -500, z0: z, x1: 170, z1: z, w: 14 }); continue; }
    roads.push({ x0: -500, z0: z, x1: 500, z1: z, w: 14 });
  }
  // The causeway: a bridge road over the lagoon, east-west at z = 330.
  roads.push({ x0: 150, z0: 330, x1: 520, z1: 330, w: 18, bridge: true });
  // A short link from the causeway's west end back to the grid (x = 160 road).
  roads.push({ x0: 160, z0: 170, x1: 160, z1: 330, w: 14 });
  return roads;
}

// Nearest point on any road (used to snap cars/peds and to test "on road").
export function nearestRoadPoint(x, z, roads) {
  let best = null, bestD = 1e9;
  for (const r of roads) {
    const dx = r.x1 - r.x0, dz = r.z1 - r.z0;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((x - r.x0) * dx + (z - r.z0) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = r.x0 + dx * t, pz = r.z0 + dz * t;
    const d = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d < bestD) { bestD = d; best = { x: px, z: pz, heading: Math.atan2(dx, dz) }; }
  }
  return best;
}

export function createCity(seed) {
  const rng = makeRng(seed);
  const roads = buildRoads();
  const buildings = [];
  const palms = [];
  const signs = [];

  // Buildings: one per block between roads (blocks are ~80 units).
  for (let ix = 0; ix < ROAD_X.length - 1; ix++) {
    for (let iz = 0; iz < ROAD_Z.length - 1; iz++) {
      const x0 = ROAD_X[ix] + ROAD_HALF + 5, x1 = ROAD_X[ix + 1] - ROAD_HALF - 5;
      const z0 = ROAD_Z[iz] + ROAD_HALF + 5, z1 = ROAD_Z[iz + 1] - ROAD_HALF - 5;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (!isLand(cx, cz)) continue; // no buildings in the lagoon
      if (isOnCauseway(cx, cz)) continue;
      const d = districtAt(cx, cz);
      const pal = PALETTES[d];
      // Some blocks stay empty (plazas / parking) so the city breathes.
      if (rng.chance(0.14)) continue;
      const w = Math.min(x1 - x0, rng.range(28, 52));
      const dep = Math.min(z1 - z0, rng.range(28, 52));
      const h = rng.range(pal.hMin, pal.hMax);
      const base = rng.pick(pal.base);
      const shade = rng.range(0.85, 1.08);
      const color = [base[0] * shade, base[1] * shade, base[2] * shade];
      const bx = cx + rng.range(-4, 4), bz = cz + rng.range(-4, 4);
      // Lit windows: a few warm quads on the faces (emissive in the renderer).
      const wins = [];
      const floors = Math.max(1, Math.floor(h / 7));
      for (let f = 0; f < floors; f++) {
        const wy = 4 + f * 7;
        if (wy > h - 3) break;
        const n = rng.int(1, 3);
        for (let k = 0; k < n; k++) {
          wins.push({ face: rng.int(0, 3), u: rng.range(-0.35, 0.35), y: wy, w: rng.range(2.2, 3.4), h: rng.range(2.6, 3.6) });
        }
      }
      buildings.push({ x: bx, z: bz, w, d: dep, h, color, district: d, trim: pal.trim, windows: wins });
    }
  }

  // Palms along the Neon Row boulevard, the causeway approach and the waterfront.
  const palmSpots = [];
  for (let x = -140; x <= 140; x += 28) { palmSpots.push([x, -14]); palmSpots.push([x, 14]); }
  for (let x = 180; x <= 500; x += 40) { palmSpots.push([x, 316]); palmSpots.push([x, 344]); }
  for (let z = -120; z <= 120; z += 40) { palmSpots.push([-174, z]); }
  for (const [x, z] of palmSpots) {
    if (!isLand(x, z)) continue;
    palms.push({ x: x + rng.range(-2, 2), z: z + rng.range(-2, 2), h: rng.range(7, 11), lean: rng.range(-0.12, 0.12), phase: rng.range(0, 6.28) });
  }

  // Neon signs on the boulevard (text comes from a canvas texture in the renderer).
  const signTexts = ['NEON ROW', 'AZURA BAY', 'HOTEL LUMEN', 'CASINO SOL', 'DINER 24', 'BAR MARLIN', 'MOTEL KEYS', 'PIER 9', 'TACOS', 'CINEMA'];
  for (let i = 0; i < signTexts.length; i++) {
    const x = -150 + i * 32 + rng.range(-4, 4);
    const z = (i % 2 === 0 ? -16 : 16);
    const face = z < 0 ? 0 : 2; // faces the boulevard
    signs.push({ x, z, y: rng.range(10, 22), w: rng.range(10, 16), h: rng.range(3, 5), text: signTexts[i], face, color: rng.pick([[1, 0.25, 0.55], [0.25, 0.9, 1], [1, 0.75, 0.2], [0.6, 1, 0.4], [1, 0.5, 0.9]]) });
  }

  return { seed, roads, buildings, palms, signs, water: { x0: 180, z0: 180, x1: 520, z1: 520 } };
}

// Named places the missions use (all on land, on or near a road).
export const PLACES = {
  playerStart: { x: -20, z: 0, heading: Math.PI / 2 },
  eliCar: { x: -8, z: 0, heading: Math.PI / 2 },
  boulevard: { x: 60, z: 0, heading: 0 },
  reedwaterStash: { x: -320, z: 80, heading: 0 },
  harbourDocks: { x: 400, z: -240, heading: 0 },
  causewayMid: { x: 340, z: 330, heading: 0 },
  causewayEast: { x: 480, z: 330, heading: 0 },
  veraVan: { x: 300, z: -320, heading: 0 },
  hawkDrop: { x: -240, z: 400, heading: 0 },
  veraArena: { x: 400, z: -320, heading: 0 },
  keysIsland: { x: 475, z: 330, heading: 0 },
};
