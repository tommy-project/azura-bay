// Azura Bay: the Game. Owns all state, the fixed-timestep loop, the low chase
// camera, missions, save, pickups and the staged-shot mode. The input object
// is the single source of truth for controls, so a human and the automated
// playtest drive the same code path.
import { makeRng } from './rng.js';
import { createCity, districtAt, PLACES } from './city.js';
import { createRenderer } from './render.js';
import { createCar, createHeli, updateTraffic, spawnParked, spawnTraffic } from './vehicles.js';
import { createPlayer, updatePlayer, damagePlayer } from './player.js';
import { MISSIONS, updateMission, updateEnemies } from './missions.js';
import { createPolice, addWanted, updatePolice } from './police.js';
import { updateHUD, drawMinimap, cycleRadio } from './hud.js';

export const SEED = 20261119;
const SAVE_KEY = 'azura-bay-save-v1';
const STEP = 1 / 60;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.viewW = canvas.width; this.viewH = canvas.height;
    this.city = createCity(SEED);
    this.rng = makeRng(SEED);
    this.renderer = createRenderer(canvas, this.city);
    this.player = createPlayer(PLACES.playerStart.x, PLACES.playerStart.z);
    this.police = createPolice();
    this.enemies = []; this.wave = []; this.boss = null; this.bossDown = false;
    this.pickups = []; this.kills = 0; this.pistolTaken = false;
    this.cars = []; this.peds = [];
    this.mission = null; this.missionStage = 0; this.missionStart = { ...PLACES.playerStart };
    this.missionsDone = 0; this.money = 0; this.streetCred = 0;
    this.time = 0; this.started = false; this.over = false;
    this.dispatch = []; this.currentDistrict = 'Neon Row'; this.currentHeat = 0;
    this.dialogue = null; this.radioStation = 0; this.saveMsg = '';
    this.objectivePos = null; this.tracerFx = null;
    this.camera = { eye: [0, 3, -10], target: [0, 1, 0], fov: 62 };
    this.camHeading = 0;
    this.shotMode = 0; this.shotReady = false;
    this.input = {
      up: false, down: false, left: false, right: false, sprint: false,
      fire: false, interact: false, handbrake: false,
      mouseX: undefined, mouseY: undefined, mouseDown: false,
      aimSet: false, aimX: 0, aimZ: 0,
    };
    this.acc = 0; this.lastT = 0;
    this._saveT = 0;
    this.spawnWorld();
    this.load();
  }

  // ---- world population (deterministic) ----
  spawnWorld() {
    const rng = this.rng;
    // The hero car (Eli's) parked near the player start.
    const eli = createCar('comet', PLACES.eliCar.x, PLACES.eliCar.z, PLACES.eliCar.heading, {});
    eli.isEliCar = true;
    this.cars.push(eli);
    this.eliCar = eli;
    // Parked stealable cars around the city.
    this.cars.push(...spawnParked(rng, this.city, 0, 0, 8));
    // Moving traffic.
    const traffic = spawnTraffic(rng, this.city, 12, 0, 0);
    for (const c of traffic) c.traffic = true;
    this.cars.push(...traffic);
    // Pedestrians on the sidewalks.
    const cols = [[0.75, 0.7, 0.6], [0.4, 0.5, 0.7], [0.7, 0.4, 0.4], [0.5, 0.65, 0.45], [0.85, 0.8, 0.7]];
    for (let i = 0; i < 30; i++) {
      const x = rng.range(-420, 420), z = rng.range(-420, 420);
      this.peds.push({ x, z, heading: rng.range(0, Math.PI * 2), speed: rng.range(1.2, 2.2), color: rng.pick(cols), wp: null });
    }
  }

  spawnParkedNear(x, z, n) {
    const list = spawnParked(this.rng, this.city, x, z, n);
    for (const c of list) c.parked = true;
    this.cars.push(...list);
  }
  spawnVeraVan() {
    const v = createCar('harbour', PLACES.veraVan.x, PLACES.veraVan.z, 0, { parked: true });
    v.isVeraVan = true; v.name = 'Vera\u2019s Van';
    this.cars.push(v);
    this.veraVan = v;
  }

  // ---- dialogue / wanted / damage (helpers the missions call) ----
  say(who, text) { this.dialogue = { who, text, t: 5 }; }
  addWanted(n, reason) { addWanted(this, n, reason === 'carjacking' ? 25 : n * 12); }
  damagePlayer(amount) { damagePlayer(this.player, amount); if (this.player.dead) this.say('Eli', 'Mara! Get up — we are not done yet.'); }

  // ---- missions ----
  startMission(n) {
    const m = MISSIONS[n - 1];
    if (!m) { this.mission = null; return; }
    this.mission = m; this.missionStage = 0;
    this.missionStart = { ...m.start };
    this.wave = []; this.enemies = [];
    this.boss = null; this.bossDown = false; this.pistolTaken = false;
    this.renderer.setMode(m.tod);
    this.player.x = m.start.x; this.player.z = m.start.z;
    this.player.heading = m.start.heading || 0;
    this.player.hp = 100;
    if (this.player.car) { this.player.car.speed = 0; this.player.car = null; this.player.onFoot = true; }
    if (m.onStart) m.onStart(this);
    const st = m.stages[0];
    if (st && st.onEnter) st.onEnter(this);
    this.say('Mara', m.briefing);
    this.updateObjective();
  }
  onMissionComplete(m) {
    this.save();
    if (m.num >= 7) { this.mission = null; this.over = true; this.say('Mara', 'Vera is done. Azura Bay is ours.'); return; }
    this.startMission(m.num + 1);
  }
  updateObjective() {
    const m = this.mission;
    if (!m) { this.objectivePos = null; return; }
    const st = m.stages[this.missionStage];
    if (!st) { this.objectivePos = null; return; }
    // The objective marker follows the stage: a place, the wave, or the boss.
    if (m.num === 1 && this.missionStage === 0) this.objectivePos = this.eliCar;
    else if (m.num === 1 && this.missionStage === 1) this.objectivePos = this.eliCar;
    else if (m.num === 1 && this.missionStage === 2) this.objectivePos = PLACES.boulevard;
    else if (m.num === 2 && this.missionStage === 0) this.objectivePos = this.nearestParked();
    else if (m.num === 3 && this.missionStage === 0) this.objectivePos = PLACES.reedwaterStash;
    else if (m.num === 3 && this.missionStage === 1) this.objectivePos = this.waveAlivePos() || PLACES.reedwaterStash;
    else if (m.num === 3 && this.missionStage === 2) this.objectivePos = PLACES.reedwaterStash;
    else if (m.num === 4 && this.missionStage === 0) this.objectivePos = PLACES.harbourDocks;
    else if (m.num === 4 && this.missionStage === 1) this.objectivePos = this.waveAlivePos() || PLACES.harbourDocks;
    else if (m.num === 5 && this.missionStage === 0) this.objectivePos = PLACES.causewayMid;
    else if (m.num === 6 && this.missionStage === 0) this.objectivePos = this.veraVan || PLACES.veraVan;
    else if (m.num === 6 && this.missionStage === 1) this.objectivePos = PLACES.hawkDrop;
    else if (m.num === 7 && this.missionStage === 0) this.objectivePos = PLACES.veraArena;
    else if (m.num === 7 && this.missionStage === 1) this.objectivePos = this.boss || PLACES.veraArena;
    else this.objectivePos = null;
  }
  nearestParked() {
    let best = null, bd = 1e9;
    for (const c of this.cars) {
      if (!c.parked) continue;
      const d = Math.hypot(c.x - this.player.x, c.z - this.player.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  waveAlivePos() {
    for (const e of this.wave) if (e.hp > 0) return e;
    return null;
  }

  // ---- save / load (localStorage, honest state only) ----
  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        money: this.money, missionsDone: this.missionsDone, streetCred: this.streetCred,
        pistol: this.player.weapon === 'pistol', radio: this.radioStation,
      }));
      this.saveMsg = 'Progress saved';
    } catch (e) { this.saveMsg = ''; }
  }
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      this.money = s.money || 0; this.missionsDone = s.missionsDone || 0;
      this.streetCred = s.streetCred || 0; this.radioStation = s.radio || 0;
      if (s.pistol) { this.player.weapon = 'pistol'; this.player.ammo = 60; }
    } catch (e) { /* no save */ }
  }
  clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

  start() {
    if (this.started) return;
    this.started = true;
    this.startMission(this.missionsDone + 1 || 1);
  }

  // ---- per-frame update ----
  update(dt) {
    this.time += dt;
    if (this.dialogue) { this.dialogue.t -= dt; }
    if (!this.started) return;
    const p = this.player;
    // Enemies list is the current wave (plus nothing else).
    this.enemies = this.wave.filter((e) => e.hp > 0);
    updatePlayer(p, this.input, dt, this);
    // Traffic.
    for (const c of this.cars) {
      if (c.traffic && c !== p.car) updateTraffic(c, dt, this.city, this.rng, this.cars);
    }
    // Pedestrians: walk their waypoint, pick a new one when close.
    for (const pd of this.peds) {
      if (!pd.wp || Math.hypot(pd.wp.x - pd.x, pd.wp.z - pd.z) < 4) {
        const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(30, 90);
        pd.wp = { x: Math.max(-480, Math.min(480, pd.x + Math.cos(a) * r)), z: Math.max(-480, Math.min(480, pd.z + Math.sin(a) * r)) };
      }
      const dx = pd.wp.x - pd.x, dz = pd.wp.z - pd.z;
      const d = Math.hypot(dx, dz) || 1;
      pd.heading = Math.atan2(dx, dz);
      pd.x += (dx / d) * pd.speed * dt; pd.z += (dz / d) * pd.speed * dt;
    }
    updateEnemies(this, dt);
    updatePolice(this, dt);
    // Pickups: walk over to collect.
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < 2.6) {
        if (pk.kind === 'pistol') { p.weapon = 'pistol'; p.ammo = 60; this.pistolTaken = true; this.say('Mara', 'Pistol acquired. 60 rounds.'); }
        if (pk.kind === 'ammo') { p.ammo += pk.amount; this.say('Eli', `Picked up ${pk.amount} rounds.`); }
        this.pickups.splice(i, 1);
      }
    }
    // Mission progress.
    if (this.mission) {
      const done = updateMission(this, dt);
      if (done) this.updateObjective();
      else this.updateObjective();
    }
    // Firing the pistol draws attention.
    if (p.flashT > 0 && p.weapon === 'pistol') {
      const d = districtAt(p.x, p.z);
      this.police.heat[d] = Math.min(100, (this.police.heat[d] || 0) + dt * 2);
    }
    // Periodic autosave.
    this._saveT += dt;
    if (this._saveT > 12) { this._saveT = 0; this.save(); }
    this.updateCamera(dt);
  }

  updateCamera(dt) {
    const p = this.player;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    let ex, ez, ey, tx, tz, ty;
    if (p.car) {
      // Low chase: close enough that the car is large in the frame, high
      // enough to read the road ahead. The target sits ahead so the car
      // sits low in the frame instead of blocking the street.
      ex = p.x - fx * 7.5; ez = p.z - fz * 7.5; ey = 2.8;
      tx = p.x + fx * 13; tz = p.z + fz * 13; ty = 1.0;
    } else {
      // On foot: further back so Mara reads at a glance without blocking
      // the street, and the target ahead so she sits low in the frame.
      ex = p.x - fx * 7.0; ez = p.z - fz * 7.0; ey = 3.0;
      tx = p.x + fx * 13; tz = p.z + fz * 13; ty = 1.5;
    }
    const k = 1 - Math.exp(-dt * 5);
    const c = this.camera;
    c.eye[0] += (ex - c.eye[0]) * k; c.eye[1] += (ey - c.eye[1]) * k; c.eye[2] += (ez - c.eye[2]) * k;
    c.target[0] += (tx - c.target[0]) * k; c.target[1] += (ty - c.target[1]) * k; c.target[2] += (tz - c.target[2]) * k;
    this.camHeading = Math.atan2(c.target[0] - c.eye[0], c.target[2] - c.eye[2]);
  }

  // ---- render one frame ----
  render() {
    const R = this.renderer;
    const p = this.player;
    const c = this.camera;
    R.begin(c.eye, c.target, c.fov);
    R.drawStatic();
    const b = R.batches;
    for (const car of this.cars) {
      if (car === this.player.car) R.drawCar(car);
      else if (car.traffic || car.parked || car.dispatchName || car.isVeraVan || car.isEliCar) R.drawCar(car);
    }
    for (const pd of this.peds) R.drawPed(pd);
    // The player on foot (Mara, in a bright jacket so she reads at a glance).
    if (this.player.onFoot) R.drawPed({ x: p.x, z: p.z, heading: p.heading, color: [0.9, 0.25, 0.45] });
    for (const e of this.wave) if (e.hp > 0) {
      R.drawPed({ x: e.x, z: e.z, heading: Math.atan2(this.player.x - e.x, this.player.z - e.z), color: [0.35, 0.25, 0.55] });
      // Enemy health bar (a small floating quad above the head).
      const w = 2.2 * (e.hp / e.maxHp);
      R.quad(b.emis, [e.x - 1.1, 2.5, e.z], [e.x + 1.1, 2.5, e.z], [e.x + 1.1, 2.7, e.z], [e.x - 1.1, 2.7, e.z], [0, 0, 1], [0.4, 0.4, 0.4]);
      R.quad(b.emis, [e.x - 1.1, 2.5, e.z], [e.x - 1.1 + w, 2.5, e.z], [e.x - 1.1 + w, 2.7, e.z], [e.x - 1.1, 2.7, e.z], [0, 0, 1], [1, 0.25, 0.2]);
    }
    if (this.boss && this.boss.hp > 0) {
      const bs = this.boss;
      R.drawPed({ x: bs.x, z: bs.z, heading: Math.atan2(this.player.x - bs.x, this.player.z - bs.z), color: [0.75, 0.15, 0.35] });
      const w = 3.4 * (bs.hp / bs.maxHp);
      R.quad(b.emis, [bs.x - 1.7, 2.6, bs.z], [bs.x + 1.7, 2.6, bs.z], [bs.x + 1.7, 2.85, bs.z], [bs.x - 1.7, 2.85, bs.z], [0, 0, 1], [0.4, 0.4, 0.4]);
      R.quad(b.emis, [bs.x - 1.7, 2.6, bs.z], [bs.x - 1.7 + w, 2.6, bs.z], [bs.x - 1.7 + w, 2.85, bs.z], [bs.x - 1.7, 2.85, bs.z], [0, 0, 1], [1, 0.2, 0.5]);
    }
    if (this.police.heli) R.drawHeli(this.police.heli, this.time);
    // Pickups: a small glowing marker.
    for (const pk of this.pickups) {
      const col = pk.kind === 'pistol' ? [1, 0.85, 0.2] : [0.4, 1, 0.5];
      R.box(b.emis, pk.x, 0.7 + Math.sin(this.time * 3) * 0.15, pk.z, 0.9, 0.9, 0.9, col, this.time);
    }
    // Objective marker: a glowing pillar at the target.
    if (this.objectivePos && this.started) {
      const o = this.objectivePos;
      const pulse = 0.6 + 0.4 * Math.sin(this.time * 4);
      R.quad(b.emis, [o.x - 1.5, 0.2, o.z], [o.x + 1.5, 0.2, o.z], [o.x + 1.5, 6, o.z], [o.x - 1.5, 6, o.z], [0, 0, 1], [1 * pulse, 0.82 * pulse, 0.25 * pulse]);
    }
    // Muzzle flash + tracers.
    if (p.flashT > 0) R.drawFlash(p.x, 1.35, p.z, p.heading);
    if (p.tracer) {
      const t = p.tracer;
      R.quad(b.emis, [t.x0, 1.3, t.z0], [t.x1, 1.3, t.z1], [t.x1, 1.45, t.z1], [t.x0, 1.45, t.z0], [0, 1, 0], [1, 0.9, 0.5]);
    }
    if (this.tracerFx && this.tracerFx.t > 0) {
      const t = this.tracerFx;
      R.quad(b.emis, [t.x0, 1.3, t.z0], [t.x1, 1.3, t.z1], [t.x1, 1.45, t.z1], [t.x0, 1.45, t.z0], [0, 1, 0], [1, 0.5, 0.3]);
      this.tracerFx.t -= 1 / 60;
    }
    R.end();
    updateHUD(this);
    drawMinimap(this, this.city);
  }

  // ---- the animation loop (fixed timestep) ----
  loop(t) {
    const now = t / 1000;
    if (!this.lastT) this.lastT = now;
    let dt = now - this.lastT;
    this.lastT = now;
    if (dt > 0.25) dt = 0.25;
    this.acc += dt;
    let n = 0;
    while (this.acc >= STEP && n < 5) { this.update(STEP); this.acc -= STEP; n++; }
    if (n === 5) this.acc = 0;
    this.render();
    if (!this.shotMode) requestAnimationFrame((tt) => this.loop(tt));
  }
  run() { requestAnimationFrame((t) => this.loop(t)); }

  // ---- staged shots (frozen scene, no simulation advance) ----
  stageShot(n, cfg) {
    this.shotMode = n;
    this.started = true;
    const R = this.renderer;
    if (n === 1) {
      // Hero: dusk, Neon Row boulevard, low chase behind the Comet GT.
      R.setMode('dusk');
      this.startMission(1);
      this.missionStage = 2;
      const car = this.eliCar;
      this.player.car = car; this.player.onFoot = false; car.speed = 22;
      car.x = 20; car.z = 0; car.heading = Math.PI / 2; car.speed = 22;
      this.player.x = car.x; this.player.z = car.z; this.player.heading = car.heading;
      this.updateCamera(1);
      this.updateCamera(1);
    } else if (n === 2) {
      // Pursuit: sunset on the causeway, heli low, police boxing in, 4 stars.
      R.setMode('sunset');
      this.startMission(5);
      this.missionStage = 1;
      const car = this.eliCar;
      this.player.car = car; this.player.onFoot = false;
      car.x = 340; car.z = 330; car.heading = Math.PI / 2; car.speed = 34;
      this.player.x = car.x; this.player.z = car.z; this.player.heading = car.heading;
      this.police.wanted = 4;
      updatePolice(this, 0.5);
      // Stage the pursuit so the frame reads: the hero car large in the
      // centre, police ahead in the distance, the heli overhead — and no
      // police car parked on the camera's line of sight to the hero car.
      const pc = this.police.units;
      const spots = [[324, 322], [326, 338], [360, 322], [365, 338]];
      for (let i = 0; i < pc.length && i < spots.length; i++) {
        pc[i].car.x = spots[i][0]; pc[i].car.z = spots[i][1];
        pc[i].car.heading = Math.PI / 2; pc[i].car.speed = 30 + i;
      }
      if (this.police.heli) { this.police.heli.x = 355; this.police.heli.z = 325; this.police.heli.y = 18; }
      // Refresh the dispatch distances so the HUD matches the staged spots.
      for (const u of this.police.units) u.dist = Math.round(Math.hypot(u.car.x - this.player.x, u.car.z - this.player.z));
      this.dispatch = this.police.units.map((u) => ({ name: u.name, dist: u.dist, state: u.state }));
      if (this.police.roadblock) this.dispatch.push({ name: 'ROADBLOCK', dist: Math.round(Math.hypot(this.police.roadblock.x - this.player.x, this.police.roadblock.z - this.player.z)), state: 'ROADBLOCK' });
      if (this.police.heli) this.dispatch.push({ name: 'GULL-1', dist: Math.round(Math.hypot(this.police.heli.x - this.player.x, this.police.heli.z - this.player.z)), state: 'SPOTLIGHT' });
      this.updateCamera(1); this.updateCamera(1);
    } else if (n === 3) {
      // Combat: M7 boss fight in the harbour, pistol out, muzzle flash.
      R.setMode('dusk');
      this.startMission(7);
      this.missionStage = 1;
      const m = this.mission;
      const st = m.stages[1];
      if (st && st.onEnter) st.onEnter(this);
      this.player.weapon = 'pistol'; this.player.ammo = 48;
      this.player.x = PLACES.veraArena.x - 26; this.player.z = PLACES.veraArena.z + 10;
      this.player.aimX = this.boss.x; this.player.aimZ = this.boss.z;
      this.player.heading = Math.atan2(this.boss.x - this.player.x, this.boss.z - this.player.z);
      this.player.flashT = 1; // frozen frame keeps the flash visible
      this.player.tracer = { x0: this.player.x, z0: this.player.z, x1: this.boss.x, z1: this.boss.z, t: 1 };
      this.updateCamera(1); this.updateCamera(1);
    } else {
      // World: causeway + lagoon at dusk, city skyline behind.
      R.setMode('dusk');
      this.startMission(1);
      this.missionStage = 2;
      const car = this.eliCar;
      this.player.car = car; this.player.onFoot = false;
      car.x = 300; car.z = 330; car.heading = Math.PI / 2; car.speed = 18;
      this.player.x = car.x; this.player.z = car.z; this.player.heading = car.heading;
      this.updateCamera(1); this.updateCamera(1);
    }
    this.updateObjective();
    this.updateHUDShot();
    this.render();
    this.shotReady = true;
  }
  updateHUDShot() { updateHUD(this); drawMinimap(this, this.city); }
}
