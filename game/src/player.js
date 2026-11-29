// The player: on-foot movement, driving, carjacking, combat.
// Input is one plain object (keys + mouse + optional world aim point), so the
// same code drives the game for a human and for the automated playtest.
// Facing on foot follows the aim point; in a car the camera follows the car.
import { blockedAt, moveCollide } from './vehicles.js';

export const PISTOL_RANGE = 42;
export const PISTOL_DAMAGE = 12;
export const FIST_RANGE = 2.4;
export const FIST_DAMAGE = 8;

export function createPlayer(x, z) {
  return {
    x, z, heading: 0, hp: 100, armour: 0,
    onFoot: true, car: null, weapon: 'fists', ammo: 0,
    speed: 0, walkSpeed: 7, sprintSpeed: 11,
    fireCd: 0, flashT: 0, tracer: null, dead: false, deadT: 0,
    aimX: x, aimZ: z - 10,
  };
}

// Screen mouse (pixels) -> ground point, from the camera eye/target/fov.
// No matrix inverse needed: build the ray from the camera basis directly.
export function screenToGround(mx, my, vw, vh, eye, target, fovDeg) {
  const fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  const f = [fx / fl, fy / fl, fz / fl];
  let rx = -f[2], ry = 0, rz = f[0];
  const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
  const ux = f[1] * rz - f[2] * ry, uy = f[2] * rx - f[0] * rz, uz = f[0] * ry - f[1] * rx;
  const nx = (mx / vw) * 2 - 1, ny = 1 - (my / vh) * 2;
  const tan = Math.tan((fovDeg * Math.PI / 180) / 2), asp = vw / vh;
  const dx = f[0] + rx * nx * tan * asp + ux * ny * tan;
  const dy = f[1] + ry * nx * tan * asp + uy * ny * tan;
  const dz = f[2] + rz * nx * tan * asp + uz * ny * tan;
  if (dy >= -0.001) return null;
  const t = -eye[1] / dy;
  return [eye[0] + dx * t, eye[2] + dz * t];
}

export function damagePlayer(p, amount) {
  if (p.dead) return;
  let left = amount;
  if (p.armour > 0) { const a = Math.min(p.armour, left); p.armour -= a; left -= a; }
  p.hp -= left;
  if (p.hp <= 0) { p.hp = 0; p.dead = true; p.deadT = 0; }
}

// Respawn at the mission start: full health, stage reset, wanted cleared.
export function respawnPlayer(p, game) {
  const s = game.missionStart || { x: -20, z: 30 };
  p.x = s.x; p.z = s.z; p.heading = 0;
  p.hp = 100; p.armour = 0; p.dead = false; p.deadT = 0;
  p.onFoot = true;
  if (p.car) { p.car.speed = 0; p.car = null; }
  game.wanted = 0;
  game.evadeT = 0;
  if (game.mission) game.mission.stage = 0;
}

// The nearest damageable target (enemy or boss) within range and roughly
// along the aim direction. Returns {t, dist, kind} or null.
function pickTarget(px, pz, ax, az, range, list) {
  const dx = ax - px, dz = az - pz;
  const ad = Math.hypot(dx, dz) || 1;
  const ux = dx / ad, uz = dz / ad;
  let best = null, bestD = range;
  for (const t of list) {
    if (t.hp <= 0) continue;
    const ex = t.x - px, ez = t.z - pz;
    const d = Math.hypot(ex, ez);
    if (d > range || d > bestD) continue;
    // Must be within a generous cone of the aim direction.
    const dot = (ex * ux + ez * uz) / (d || 1);
    if (dot < 0.55 && d > 6) continue;
    best = t; bestD = d;
  }
  return best ? { t: best, dist: bestD } : null;
}

export function updatePlayer(p, input, dt, game) {
  if (p.dead) {
    p.deadT += dt;
    if (p.deadT > 1.6) respawnPlayer(p, game);
    return;
  }
  p.fireCd -= dt; p.flashT -= dt;
  if (p.tracer) { p.tracer.t -= dt; if (p.tracer.t <= 0) p.tracer = null; }

  // Aim: autopilot world point wins, else the mouse ground point.
  // With no mouse yet, keep the aim ahead of the player so the heading
  // the mission started with is preserved instead of snapping to a default.
  if (input.aimSet) { p.aimX = input.aimX; p.aimZ = input.aimZ; }
  else if (input.mouseX !== undefined && game.camera) {
    const g = screenToGround(input.mouseX, input.mouseY, game.viewW, game.viewH, game.camera.eye, game.camera.target, game.camera.fov);
    if (g) { p.aimX = g[0]; p.aimZ = g[1]; }
  } else {
    p.aimX = p.x + Math.sin(p.heading) * 10;
    p.aimZ = p.z + Math.cos(p.heading) * 10;
  }
  p.heading = Math.atan2(p.aimX - p.x, p.aimZ - p.z);

  if (p.car) {
    // ---- driving ----
    const car = p.car;
    const m = car;
    if (input.up) car.speed += m.accel * dt;
    else if (input.down) car.speed -= m.accel * 0.9 * dt;
    else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 12 * dt);
    if (input.handbrake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 40 * dt);
    car.speed = Math.max(-14, Math.min(m.top, car.speed));
    const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const dir = car.speed >= 0 ? 1 : -1;
    car.heading += steer * m.turn * dir * Math.min(1, Math.abs(car.speed) / 10 + 0.25) * dt;
    const [nx, nz] = moveCollide(car.x, car.z, Math.sin(car.heading) * car.speed * dt, Math.cos(car.heading) * car.speed * dt, 1.7, game.city);
    const hitWall = (nx === car.x && Math.abs(Math.sin(car.heading) * car.speed * dt) > 0.01) || (nz === car.z && Math.abs(Math.cos(car.heading) * car.speed * dt) > 0.01);
    if (hitWall && Math.abs(car.speed) > 12) {
      car.condition = Math.max(0, car.condition - 4);
      car.speed *= 0.45;
      if (car.condition <= 0) { car.speed = 0; }
    }
    car.x = nx; car.z = nz;
    p.x = car.x; p.z = car.z;
    p.heading = car.heading;
    if (input.interact) {
      // Exit the car.
      p.car = null; p.onFoot = true;
      const bx = car.x - Math.sin(car.heading) * 0, bz = car.z - Math.cos(car.heading) * 0;
      p.x = bx - Math.cos(car.heading) * 2.4; p.z = bz + Math.sin(car.heading) * 2.4;
      input.interact = false;
    }
    return;
  }

  // ---- on foot ----
  const camH = game.camHeading || 0;
  let mx = 0, mz = 0;
  if (input.up) { mx += Math.sin(camH); mz += Math.cos(camH); }
  if (input.down) { mx -= Math.sin(camH); mz -= Math.cos(camH); }
  if (input.left) { mx -= Math.cos(camH); mz += Math.sin(camH); }
  if (input.right) { mx += Math.cos(camH); mz -= Math.sin(camH); }
  const ml = Math.hypot(mx, mz);
  if (ml > 0.01) {
    const sp = input.sprint ? p.sprintSpeed : p.walkSpeed;
    const [nx, nz] = moveCollide(p.x, p.z, (mx / ml) * sp * dt, (mz / ml) * sp * dt, 0.7, game.city);
    p.x = nx; p.z = nz;
    p.speed = sp;
  } else p.speed = 0;

  // Enter / carjack a car.
  if (input.interact) {
    input.interact = false;
    let best = null, bestD = 4.2;
    for (const c of game.cars) {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < bestD) { best = c; bestD = d; }
    }
    if (best) {
      const wasParked = best.parked || best.traffic;
      p.car = best; p.onFoot = false; best.parked = false; best.traffic = false;
      best.speed = 0;
      if (wasParked) {
        best.stolen = true;
        game.addWanted(1, 'carjacking');
      }
    }
  }

  // ---- combat ----
  const targets = [];
  for (const e of game.enemies) if (e.hp > 0) targets.push(e);
  if (game.boss && game.boss.hp > 0) targets.push(game.boss);
  if (input.fire && p.fireCd <= 0) {
    if (p.weapon === 'pistol' && p.ammo > 0) {
      p.fireCd = 0.25; p.ammo--; p.flashT = 0.07;
      const hit = pickTarget(p.x, p.z, p.aimX, p.aimZ, PISTOL_RANGE, targets);
      const gx = p.x + Math.sin(p.heading) * 1.0, gz = p.z + Math.cos(p.heading) * 1.0;
      if (hit) {
        hit.t.hp -= PISTOL_DAMAGE;
        hit.t.lastHit = game.time;
        p.tracer = { x0: gx, z0: gz, x1: hit.t.x, z1: hit.t.z, t: 0.07 };
        if (hit.t.hp <= 0 && hit.t.onDeath) hit.t.onDeath(game);
      } else {
        p.tracer = { x0: gx, z0: gz, x1: p.aimX, z1: p.aimZ, t: 0.07 };
      }
    } else if (p.weapon === 'fists') {
      p.fireCd = 0.4; p.flashT = 0.05;
      const hit = pickTarget(p.x, p.z, p.aimX, p.aimZ, FIST_RANGE, targets);
      if (hit) {
        hit.t.hp -= FIST_DAMAGE;
        hit.t.lastHit = game.time;
        if (hit.t.hp <= 0 && hit.t.onDeath) hit.t.onDeath(game);
      }
    }
  }
}
