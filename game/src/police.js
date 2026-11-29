// Police: the per-district HEAT system, wanted stars, the dispatch list,
// roadblocks and the helicopter. The police remember crime per district: a
// HOT district's units see further and answer faster. Wanted falls only
// while the player stays out of sight.
import { districtAt, nearestRoadPoint } from './city.js';
import { createCar, updatePoliceCar, createHeli, updateHeli } from './vehicles.js';

export const MAX_WANTED = 4;
const UNIT_NAMES = ['MARLIN', 'SNAPPER', 'TARPON', 'REEF'];

export function heatState(h) { return h > 60 ? 'HOT' : h >= 30 ? 'WARM' : 'COLD'; }

export function createPolice() {
  return {
    wanted: 0, heat: {}, units: [], heli: null, roadblock: null,
    seen: false, evadeT: 0, wantedTimer: 0,
    sightBase: 42, lastSeenX: 0, lastSeenZ: 0,
  };
}

// A crime in the player's current district: wanted up, that district hotter.
export function addWanted(game, n, heatAdd) {
  const pol = game.police;
  pol.wanted = Math.min(MAX_WANTED, pol.wanted + n);
  const d = districtAt(game.player.x, game.player.z);
  pol.heat[d] = Math.min(100, (pol.heat[d] || 0) + (heatAdd === undefined ? n * 12 : heatAdd));
  pol.evadeT = 0; pol.wantedTimer = 0;
  pol.lastSeenX = game.player.x; pol.lastSeenZ = game.player.z;
}

function spawnUnit(game, name) {
  const p = game.player;
  const rng = game.rng;
  const spot = nearestRoadPoint(p.x + rng.range(-90, 90), p.z + rng.range(-90, 90), game.city.roads);
  const x = spot ? spot.x : p.x + 80, z = spot ? spot.z : p.z + 80;
  const car = createCar('police', x, z, Math.atan2(p.x - x, p.z - z), { state: 'pursuit' });
  car.dispatchName = name;
  return { name, kind: 'car', car, state: 'PURSUIT', dist: 0 };
}

function desiredGround(wanted) {
  if (wanted <= 0) return 0;
  if (wanted <= 2) return 2;
  if (wanted === 3) return 3;
  return 4;
}

export function updatePolice(game, dt) {
  const pol = game.police;
  const p = game.player;
  const dNow = districtAt(p.x, p.z);
  const hot = (pol.heat[dNow] || 0) > 60;
  const sight = pol.sightBase + (hot ? 15 : 0) + (p.car ? 6 : -6);

  // ---- spawn / despawn ground units to match the wanted level ----
  const want = desiredGround(pol.wanted);
  while (pol.units.length < want) pol.units.push(spawnUnit(game, UNIT_NAMES[pol.units.length]));
  while (pol.units.length > want) {
    const u = pol.units.pop();
    const i = game.cars.indexOf(u.car);
    if (i >= 0) game.cars.splice(i, 1);
  }
  for (const u of pol.units) if (!game.cars.includes(u.car)) game.cars.push(u.car);

  // ---- helicopter at wanted >= 3 ----
  if (pol.wanted >= 3 && !pol.heli) pol.heli = createHeli(p.x + 40, p.z + 40);
  if (pol.wanted < 3 && pol.heli) pol.heli = null;
  if (pol.heli) updateHeli(pol.heli, dt, p, game.time);

  // ---- roadblock at wanted >= 3: two cars across the road ahead ----
  if (pol.wanted >= 3 && !pol.roadblock) {
    const ahead = 70;
    const hx = Math.sin(p.heading), hz = Math.cos(p.heading);
    const cx = p.x + hx * ahead, cz = p.z + hz * ahead;
    const spot = nearestRoadPoint(cx, cz, game.city.roads);
    const bx = spot ? spot.x : cx, bz = spot ? spot.z : cz;
    // Cars face across the road; offset them across the lanes.
    const ax = hz, az = -hx;
    const bh = Math.atan2(ax, az);
    const c1 = createCar('police', bx + ax * 3.2, bz + az * 3.2, bh, { state: 'roadblock' });
    const c2 = createCar('police', bx - ax * 3.2, bz - az * 3.2, bh, { state: 'roadblock' });
    c1.dispatchName = 'ROADBLOCK'; c2.dispatchName = 'ROADBLOCK';
    pol.roadblock = { x: bx, z: bz, heading: bh, cars: [c1, c2] };
    game.cars.push(c1, c2);
  }
  if (pol.wanted < 3 && pol.roadblock) {
    for (const c of pol.roadblock.cars) {
      const i = game.cars.indexOf(c);
      if (i >= 0) game.cars.splice(i, 1);
    }
    pol.roadblock = null;
  }

  // ---- line of sight: any unit within the sight radius sees the player ----
  let seen = false;
  for (const u of pol.units) {
    const d = Math.hypot(u.car.x - p.x, u.car.z - p.z);
    u.dist = Math.round(d);
    if (d < sight) seen = true;
  }
  if (pol.heli) {
    const d = Math.hypot(pol.heli.x - p.x, pol.heli.z - p.z);
    if (d < sight + 10) seen = true; // the spotlight reaches a little further than ground sight
  }
  pol.seen = seen;
  if (seen) { pol.evadeT = 0; pol.wantedTimer = 0; pol.lastSeenX = p.x; pol.lastSeenZ = p.z; }
  else pol.evadeT += dt;

  // ---- wanted decays only after 5s out of sight, one star per 5s ----
  if (pol.wanted > 0 && !seen) {
    pol.wantedTimer += dt;
    if (pol.wantedTimer >= 5) { pol.wanted--; pol.wantedTimer = 0; }
  }

  // ---- heat cools slowly ----
  for (const k of Object.keys(pol.heat)) {
    pol.heat[k] = Math.max(0, pol.heat[k] - dt * 0.5);
    if (pol.heat[k] <= 0) delete pol.heat[k];
  }

  // ---- unit behaviour + dispatch states ----
  for (const u of pol.units) {
    if (pol.roadblock && (u.car === pol.roadblock.cars[0] || u.car === pol.roadblock.cars[1])) {
      u.state = 'ROADBLOCK';
      continue;
    }
    const d = updatePoliceCar(u.car, dt, p, game.city);
    u.dist = Math.round(d);
    u.state = seen ? 'PURSUIT' : 'SEARCHING';
  }

  // ---- the dispatch list the HUD shows ----
  const list = pol.units.map((u) => ({ name: u.name, dist: u.dist, state: u.state }));
  if (pol.roadblock) list.push({ name: 'ROADBLOCK', dist: Math.round(Math.hypot(pol.roadblock.x - p.x, pol.roadblock.z - p.z)), state: 'ROADBLOCK' });
  if (pol.heli) list.push({ name: 'GULL-1', dist: Math.round(Math.hypot(pol.heli.x - p.x, pol.heli.z - p.z)), state: 'SPOTLIGHT' });
  game.dispatch = list;
  game.currentDistrict = dNow;
  game.currentHeat = pol.heat[dNow] || 0;
}
