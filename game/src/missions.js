// The seven-mission story arc: Mara Voss and Eli Navarro against Vera Solano.
// Each mission is a list of stages. A stage has an objective, a NEXT line, and
// a check that advances it. Enemies hold ground at close range and shoot; the
// pistol out-ranges them, so kiting wins fights. Total payouts: $53,000.
import { PLACES } from './city.js';

export const TOTAL_PAYOUT = 53000;

// A crew member: holds ground near its anchor, shoots when the player is near.
export function spawnCrew(game, x, z, n, opts) {
  const o = opts || {};
  const wave = [];
  for (let i = 0; i < n; i++) {
    const a = (i / Math.max(1, n)) * Math.PI * 2 + (o.rot || 0);
    const ex = x + Math.cos(a) * (o.spread || 9);
    const ez = z + Math.sin(a) * (o.spread || 9);
    wave.push({
      kind: 'crew', x: ex, z: ez, anchorX: ex, anchorZ: ez,
      hp: o.hp || 40, maxHp: o.hp || 40,
      range: o.range || 28, damage: o.damage || 6, fireInt: o.fireInt || 1.4,
      fireCd: 0.5 + i * 0.35, lastHit: -99, holdR: o.holdR || 14,
      onDeath: (g) => {
        g.kills = (g.kills || 0) + 1;
        if (g.rng.next() < 0.5) g.pickups.push({ kind: 'ammo', x: ex, z: ez, amount: 24, t: 0 });
      },
    });
  }
  return wave;
}

export function spawnBoss(game, x, z) {
  const boss = {
    kind: 'boss', name: 'Vera Solano', x, z, anchorX: x, anchorZ: z,
    hp: 150, maxHp: 150, range: 36, damage: 9, fireInt: 1.1, fireCd: 1,
    lastHit: -99, holdR: 18, regen: 1.0, regenPause: 0,
    onDeath: (g) => { g.kills = (g.kills || 0) + 1; g.bossDown = true; },
  };
  return boss;
}

// Enemy AI: hold near the anchor, shoot the player when in range.
export function updateEnemies(game, dt) {
  const p = game.player;
  const list = [...game.enemies];
  if (game.boss && game.boss.hp > 0) list.push(game.boss);
  for (const e of list) {
    if (e.hp <= 0) continue;
    e.fireCd -= dt;
    if (e.kind === 'boss') {
      if (game.time - e.lastHit > 2) e.hp = Math.min(e.maxHp, e.hp + e.regen * dt);
    }
    const dx = p.x - e.x, dz = p.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d > e.range) continue;
    // Drift back toward the anchor if pushed out of the hold radius.
    const ax = e.anchorX - e.x, az = e.anchorZ - e.z;
    const ad = Math.hypot(ax, az);
    if (ad > e.holdR) { e.x += (ax / ad) * 3 * dt; e.z += (az / ad) * 3 * dt; }
    if (e.fireCd > 0 || p.dead) continue;
    e.fireCd = e.fireInt;
    // Accuracy falls with distance and with the player's speed.
    const acc = Math.max(0.18, 0.62 - d * 0.012 - (p.speed || 0) * 0.012 - (p.car ? 0.12 : 0));
    if (game.rng.next() < acc) {
      game.damagePlayer(e.damage);
      game.tracerFx = { x0: e.x, z0: e.z, x1: p.x, z1: p.z, t: 0.08, fromEnemy: true };
    } else {
      game.tracerFx = { x0: e.x, z0: e.z, x1: p.x + (game.rng.next() - 0.5) * 6, z1: p.z + (game.rng.next() - 0.5) * 6, t: 0.08, fromEnemy: true };
    }
  }
}

function near(game, place, r) {
  const p = game.player;
  return Math.hypot(p.x - place.x, p.z - place.z) < r;
}
function waveDead(game) { return game.wave.length > 0 && game.wave.every((e) => e.hp <= 0); }

export const MISSIONS = [
  {
    num: 1, name: 'First Light', payout: 1500, tod: 'dusk',
    briefing: 'Eli is waiting with the car. Get in, then take the boulevard.',
    start: PLACES.playerStart,
    stages: [
      { objective: 'Walk to Eli\u2019s car', next: 'Press F to get in', check: (g) => near(g, PLACES.eliCar, 5),
        onEnter: (g) => g.say('Eli', 'Mara. Car\u2019s yours. Let\u2019s remind this city who we are.') },
      { objective: 'Get in the car (F)', next: 'Drive to the boulevard marker', check: (g) => !!g.player.car,
        onEnter: (g) => g.say('Mara', 'Keys in. Neon Row first — Vera\u2019s people watch that street.') },
      { objective: 'Drive to the marker on Neon Row', next: 'Reach the glowing marker', check: (g) => near(g, PLACES.boulevard, 9),
        onEnter: (g) => g.say('Eli', 'Easy does it. The city is ours to take back, one block at a time.') },
    ],
  },
  {
    num: 2, name: 'Hot Wheels', payout: 2500, tod: 'dusk',
    briefing: 'We need wheels that cannot be traced. Take a parked car and lose the heat.',
    start: PLACES.boulevard,
    onStart: (g) => { g.spawnParkedNear(g.player.x, g.player.z, 2); },
    stages: [
      { objective: 'Steal a parked car (F)', next: 'It will be marked STOLEN — expect stars', check: (g) => !!(g.player.car && g.player.car.stolen),
        onEnter: (g) => g.say('Mara', 'That one. Quick hands, quiet street.') },
      { objective: 'Lose the wanted level', next: 'Break line of sight until the stars fall', check: (g) => g.police.wanted === 0,
        onEnter: (g) => g.say('Eli', 'They saw the plates. Vanish — alleys, not highways.') },
    ],
  },
  {
    num: 3, name: 'Armed and Ready', payout: 4000, tod: 'dusk',
    briefing: 'Vera\u2019s crew stashed a pistol in Reedwater. Take it from them.',
    start: PLACES.reedwaterStash,
    stages: [
      { objective: 'Reach the stash in Reedwater', next: 'Follow the marker to the waterfront', check: (g) => near(g, PLACES.reedwaterStash, 10),
        onEnter: (g) => g.say('Eli', 'Stash is by the water. Her crew is guarding it — fists only, for now.') },
      { objective: 'Deal with the crew (3)', next: 'They hold ground — close in and finish it', check: (g) => waveDead(g),
        onEnter: (g) => { g.wave = spawnCrew(g, PLACES.reedwaterStash.x, PLACES.reedwaterStash.z, 3, {}); g.say('Crew', 'Hey! That\u2019s Vera\u2019s property!'); } },
      { objective: 'Take the pistol', next: 'Walk over the glowing pistol', check: (g) => g.pistolTaken === true,
        onEnter: (g) => { g.pickups.push({ kind: 'pistol', x: PLACES.reedwaterStash.x, z: PLACES.reedwaterStash.z, amount: 0, t: 0 }); g.say('Mara', 'There it is. Now we can talk back.'); } },
    ],
  },
  {
    num: 4, name: 'Night Shift', payout: 5000, tod: 'night',
    briefing: 'The docks belong to Vera after dark. Clear her crew from Rust Harbour.',
    start: PLACES.harbourDocks,
    stages: [
      { objective: 'Reach the docks in Rust Harbour', next: 'Night work — stay sharp', check: (g) => near(g, PLACES.harbourDocks, 12),
        onEnter: (g) => g.say('Eli', 'Docks at night. Her crew owns this pier. Not after tonight.') },
      { objective: 'Clear the docks (6 crew)', next: 'Use cover and the pistol\u2019s range', check: (g) => waveDead(g),
        onEnter: (g) => { g.wave = spawnCrew(g, PLACES.harbourDocks.x, PLACES.harbourDocks.z, 6, { spread: 16, hp: 45 }); g.say('Crew', 'Intruder on the docks! Drop them!'); } },
    ],
  },
  {
    num: 5, name: 'Causeway Run', payout: 6000, tod: 'sunset',
    briefing: 'Vera tipped off the whole force: four stars. Lose them on the causeway.',
    start: PLACES.causewayMid,
    onStart: (g) => {
      g.addWanted(4, 'tipoff');
      // You start the run IN the Comet GT on the causeway — a chase on foot
      // is unwinnable against four stars and a helicopter.
      const car = g.eliCar;
      car.x = PLACES.causewayMid.x; car.z = PLACES.causewayMid.z; car.heading = Math.PI / 2; car.speed = 0;
      g.player.car = car; g.player.onFoot = false;
      g.player.x = car.x; g.player.z = car.z; g.player.heading = car.heading;
    },
    stages: [
      { objective: 'Get to the causeway', next: 'Long straight road — break their line of sight', check: (g) => near(g, PLACES.causewayMid, 16),
        onEnter: (g) => g.say('Eli', 'Four stars. The causeway is the only road they can\u2019t box in. Go!') },
      { objective: 'Lose all wanted stars', next: 'Stay out of sight until the stars fall to zero', check: (g) => g.police.wanted === 0,
        onEnter: (g) => g.say('Mara', 'Keep moving. They lose us over the water.') },
    ],
  },
  {
    num: 6, name: 'The Setup', payout: 9000, tod: 'dusk',
    briefing: 'Steal Vera\u2019s shipment van and deliver it to Hawk Ridge. She will notice.',
    start: PLACES.veraVan,
    onStart: (g) => { g.spawnVeraVan(); },
    stages: [
      { objective: 'Steal Vera\u2019s van (F)', next: 'It is parked by the warehouses', check: (g) => !!(g.player.car && g.player.car.isVeraVan),
        onEnter: (g) => g.say('Mara', 'That van is Vera\u2019s money on wheels. Take it.') },
      { objective: 'Deliver the van to Hawk Ridge', next: 'Two stars will follow — drive clean', check: (g) => !!(g.player.car && g.player.car.isVeraVan) && near(g, PLACES.hawkDrop, 11),
        onEnter: (g) => { g.addWanted(2, 'heist'); g.say('Eli', 'They know. Hawk Ridge, fast — and don\u2019t stop for anyone.'); } },
    ],
  },
  {
    num: 7, name: 'Vera', payout: 25000, tod: 'dusk',
    briefing: 'Vera Solano is at the harbour with her crew. End this. Kite her — the pistol out-ranges her crew.',
    start: PLACES.veraArena,
    stages: [
      { objective: 'Reach the arena at the harbour', next: 'Vera is waiting with her crew', check: (g) => near(g, PLACES.veraArena, 14),
        onEnter: (g) => g.say('Vera', 'Mara Voss. You came to my harbour to die? How sweet.') },
      { objective: 'Defeat Vera Solano (150 HP)', next: 'Kite her — stay at pistol range, keep shooting', check: (g) => g.bossDown === true,
        onEnter: (g) => {
          g.boss = spawnBoss(g, PLACES.veraArena.x, PLACES.veraArena.z);
          g.wave = spawnCrew(g, PLACES.veraArena.x, PLACES.veraArena.z, 4, { spread: 14, hp: 45, range: 26 });
          g.say('Eli', 'Her crew holds close. Your pistol reaches further — use it.'); } },
    ],
  },
];

// Advance the mission system by one frame. Returns 'done' when a mission completes.
export function updateMission(game, dt) {
  const m = game.mission;
  if (!m) return null;
  const st = m.stages[game.missionStage];
  if (!st) return null;
  if (st.check(game)) {
    game.missionStage++;
    if (game.missionStage >= m.stages.length) {
      game.money += m.payout;
      game.streetCred += 10 + m.num * 2;
      game.missionsDone = m.num;
      game.say('Mara', `Job done. $${m.payout.toLocaleString('en-US')} in the pocket.`);
      game.onMissionComplete(m);
      return 'done';
    }
    const nx = m.stages[game.missionStage];
    if (nx && nx.onEnter) nx.onEnter(game);
  }
  return null;
}
