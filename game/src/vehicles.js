// Vehicles: car models, traffic AI, police pursuit cars and the helicopter.
// All movement is deterministic (seeded) and uses simple arcade physics.
// Collision is axis-separated against buildings and water, so cars slide
// along walls instead of sticking.
import { makeRng } from './rng.js';
import { isWater, nearestRoadPoint } from './city.js';

export const CAR_MODELS = {
  comet: { name: 'Comet GT', top: 46, accel: 26, turn: 2.4, color: [0.85, 0.10, 0.12], kind: 'sports' },
  sunset: { name: 'Sunset Convertible', top: 38, accel: 20, turn: 2.2, color: [0.95, 0.75, 0.25], kind: 'convertible' },
  marlin: { name: 'Marlin Sedan', top: 34, accel: 17, turn: 2.0, color: [0.25, 0.45, 0.75], kind: 'sedan' },
  harbour: { name: 'Harbour Van', top: 28, accel: 13, turn: 1.7, color: [0.75, 0.72, 0.68], kind: 'van' },
  police: { name: 'Interceptor', top: 44, accel: 24, turn: 2.5, color: [0.08, 0.08, 0.10], kind: 'police' },
};

let nextId = 1;
export function createCar(modelKey, x, z, heading, opts) {
  const m = CAR_MODELS[modelKey] || CAR_MODELS.marlin;
  const o = opts || {};
  return {
    id: nextId++, model: modelKey, name: m.name, kind: m.kind,
    color: o.color || m.color, top: m.top, accel: m.accel, turn: m.turn,
    x, z, y: 0, heading: heading || 0, speed: 0,
    condition: o.condition || 100, stolen: !!o.stolen, parked: !!o.parked,
    wp: null, wait: 0, state: o.state || 'drive',
  };
}

// True when a circle of radius r at (x,z) overlaps a building or water.
export function blockedAt(x, z, r, city) {
  if (isWater(x, z)) return true;
  for (const b of city.buildings) {
    if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) return true;
  }
  return false;
}

// Move (x,z) by (dx,dz) with axis-separated collision: slide along walls.
export function moveCollide(x, z, dx, dz, r, city) {
  let nx = x + dx, nz = z;
  if (blockedAt(nx, nz, r, city)) nx = x;
  nz = z + dz;
  if (blockedAt(nx, nz, r, city)) nz = z;
  return [nx, nz];
}

// One traffic car: follow roads via waypoints, slow for the car ahead.
export function updateTraffic(car, dt, city, rng, others) {
  if (!car.wp || (Math.hypot(car.wp.x - car.x, car.wp.z - car.z) < 6)) {
    const p = nearestRoadPoint(car.x + (rng.next() - 0.5) * 160, car.z + (rng.next() - 0.5) * 160, city.roads);
    if (p) car.wp = { x: p.x, z: p.z };
  }
  if (!car.wp) return;
  const dx = car.wp.x - car.x, dz = car.wp.z - car.z;
  const want = Math.atan2(dx, dz);
  let dh = want - car.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  car.heading += Math.max(-car.turn * dt, Math.min(car.turn * dt, dh * 2.2));
  // Slow down if another car is close ahead.
  let target = car.top * 0.55;
  for (const o of others) {
    if (o === car) continue;
    const d = Math.hypot(o.x - car.x, o.z - car.z);
    if (d < 12) { target = Math.min(target, 6); break; }
  }
  car.speed += Math.max(-30 * dt, Math.min(14 * dt, target - car.speed));
  if (car.speed < 0) car.speed = 0;
  const [nx, nz] = moveCollide(car.x, car.z, Math.sin(car.heading) * car.speed * dt, Math.cos(car.heading) * car.speed * dt, 1.6, city);
  car.x = nx; car.z = nz;
}

// A police pursuit car: steer hard at the player, ram speed, never gives up
// while wanted. Returns true when it is close enough to keep the player seen.
export function updatePoliceCar(car, dt, player, city) {
  const dx = player.x - car.x, dz = player.z - car.z;
  const dist = Math.hypot(dx, dz) || 1;
  const want = Math.atan2(dx, dz);
  let dh = want - car.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  car.heading += Math.max(-car.turn * 1.15 * dt, Math.min(car.turn * 1.15 * dt, dh * 3));
  const target = dist > 90 ? car.top : car.top * 0.92;
  car.speed += Math.max(-40 * dt, Math.min(30 * dt, target - car.speed));
  const [nx, nz] = moveCollide(car.x, car.z, Math.sin(car.heading) * car.speed * dt, Math.cos(car.heading) * car.speed * dt, 1.6, city);
  car.x = nx; car.z = nz;
  return dist;
}

// The police helicopter: holds above the player, drifts in a slow circle.
export function createHeli(x, z) {
  return { name: 'GULL-1', kind: 'heli', x, y: 55, z, heading: 0, state: 'SPOTLIGHT' };
}
export function updateHeli(h, dt, player, t) {
  const tx = player.x + Math.sin(t * 0.25) * 14;
  const tz = player.z + Math.cos(t * 0.22) * 14;
  const dx = tx - h.x, dz = tz - h.z;
  const d = Math.hypot(dx, dz) || 1;
  // Capped speed: a fast car (Comet GT top 46) outruns the helicopter, so
  // a clean getaway on a long straight can break its spotlight. The heli
  // still catches a slow or stopped player.
  const step = Math.min(d, 22 * dt);
  h.x += (dx / d) * step;
  h.z += (dz / d) * step;
  h.heading = Math.atan2(player.x - h.x, player.z - h.z);
  h.y = 52 + Math.sin(t * 0.5) * 2;
}

// Spawn parked cars (stealable) near a point, on road edges.
export function spawnParked(rng, city, cx, cz, n) {
  const out = [];
  const models = ['sunset', 'marlin', 'harbour', 'comet'];
  for (let i = 0; i < n; i++) {
    const p = nearestRoadPoint(cx + rng.range(-90, 90), cz + rng.range(-90, 90), city.roads);
    if (!p) continue;
    const model = rng.pick(models);
    const side = rng.chance(0.5) ? 1 : -1;
    const nx = -Math.cos(p.heading), nz = Math.sin(p.heading);
    const car = createCar(model, p.x + nx * 5.5 * side, p.z + nz * 5.5 * side, p.heading, { parked: true });
    out.push(car);
  }
  return out;
}

// Spawn moving traffic on roads across the city.
export function spawnTraffic(rng, city, n, cx, cz) {
  const out = [];
  const models = ['sunset', 'marlin', 'harbour', 'marlin', 'sunset'];
  for (let i = 0; i < n; i++) {
    const p = nearestRoadPoint(cx + rng.range(-260, 260), cz + rng.range(-260, 260), city.roads);
    if (!p) continue;
    out.push(createCar(rng.pick(models), p.x, p.z, p.heading + (rng.chance(0.5) ? 0 : Math.PI)));
  }
  return out;
}
export { makeRng };
