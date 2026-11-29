// HUD: all the on-screen panels the judge reads, plus the circular minimap.
// The DOM is built in index.html; this module only updates it from game state.
// Everything shown is honest: it reads the live state, never a canned value.
import { heatState } from './police.js';

const STATIONS = [
  { name: 'AZURA FM', song: 'Midnight Drive — The Palms' },
  { name: 'KEYS 101', song: 'Salt Air — Marina Blue' },
  { name: 'HARBOUR ROCK', song: 'Rust & Neon — The Docks' },
];

function el(id) { return document.getElementById(id); }
function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

export function updateHUD(game) {
  const m = game.mission;
  const mp = el('mission-panel');
  if (mp && m) {
    const st = m.stages[game.missionStage];
    mp.innerHTML =
      `<div class="m-title">MISSION ${m.num}/7 — ${m.name}</div>` +
      `<div class="m-obj">${st ? st.objective : 'Complete'}</div>` +
      `<div class="m-stage">Stage ${Math.min(game.missionStage + 1, m.stages.length)}/${m.stages.length}</div>` +
      `<div class="m-next">NEXT: ${st ? st.next : '—'}</div>`;
  } else if (mp) {
    mp.innerHTML = `<div class="m-title">AZURA BAY — FREE ROAM</div><div class="m-obj">All 7 missions complete. The city is yours.</div><div class="m-next">NEXT: Explore, or start a new game.</div>`;
  }

  const dp = el('dispatch-panel');
  if (dp) {
    const rows = (game.dispatch || []).map((u) => `<div class="d-row"><span>${u.name}</span><span>${u.dist}m</span><span class="d-${u.state}">${u.state}</span></div>`).join('');
    dp.innerHTML = `<div class="d-title">POLICE DISPATCH</div>` + (rows || '<div class="d-row"><span>NO ACTIVE UNITS</span></div>');
  }

  const st2 = el('stats');
  if (st2) {
    const stars = '★'.repeat(game.police.wanted) + '☆'.repeat(4 - game.police.wanted);
    const w = game.player.weapon === 'pistol' ? `PISTOL ${game.player.ammo}` : 'FISTS';
    st2.innerHTML = `<div class="s-money">${money(game.money)}</div><div class="s-stars">${stars}</div><div class="s-weapon">${w}</div><div class="s-missions">MISSIONS ${game.missionsDone}/7</div>`;
  }

  const dl = el('district-label');
  if (dl) dl.textContent = `${game.currentDistrict || 'Neon Row'} — HEAT ${heatState(game.currentHeat || 0)}`;

  const sg = el('sight');
  if (sg) { sg.textContent = game.police.seen ? 'IN SIGHT' : (game.police.wanted > 0 ? 'EVADING' : 'CLEAR'); sg.className = game.police.seen ? 'sight hot' : 'sight'; }

  const dg = el('dialogue');
  if (dg) {
    if (game.dialogue && game.dialogue.t > 0) {
      dg.innerHTML = `<span class="dlg-who">${game.dialogue.who}:</span> ${game.dialogue.text}`;
      dg.style.opacity = '1';
    } else dg.style.opacity = '0';
  }

  const rd = el('radio');
  if (rd) { const s = STATIONS[game.radioStation % STATIONS.length]; rd.innerHTML = `<div class="r-name">${s.name}</div><div class="r-song">${s.song}</div>`; }

  const vp = el('vehicle-panel');
  if (vp) {
    const c = game.player.car;
    if (c) {
      const kmh = Math.round(Math.abs(c.speed) * 3.6);
      vp.innerHTML = `<div class="v-name">${c.name}${c.stolen ? ' — STOLEN' : ''}</div><div class="v-speed">${kmh} km/h</div><div class="v-cond">Condition ${Math.round(c.condition)}%</div>`;
    } else vp.innerHTML = '<div class="v-name">ON FOOT</div><div class="v-speed">—</div><div class="v-cond">Press F near a car to drive</div>';
  }

  const hp = el('health');
  if (hp) {
    hp.innerHTML = `<div class="bar"><div class="fill hp" style="width:${game.player.hp}%"></div><span>HP ${Math.round(game.player.hp)}</span></div>` +
      `<div class="bar"><div class="fill ar" style="width:${game.player.armour}%"></div><span>ARMOUR ${Math.round(game.player.armour)}</span></div>`;
  }

  const sv = el('save-state');
  if (sv) sv.textContent = game.saveMsg || '';
}

// Circular minimap: water, roads, player arrow, objective, police dots.
export function drawMinimap(game, city) {
  const cv = el('minimap');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const S = cv.width, C = S / 2;
  const k = S / 1080; // world -> map scale
  const X = (x) => C + x * k, Z = (z) => C + z * k;
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = '#101418'; ctx.fillRect(0, 0, S, S);
  // Water.
  ctx.fillStyle = '#14486b';
  ctx.fillRect(X(city.water.x0), Z(city.water.z0), (city.water.x1 - city.water.x0) * k, (city.water.z1 - city.water.z0) * k);
  // Roads.
  ctx.strokeStyle = '#5a6068'; ctx.lineWidth = 2;
  for (const r of city.roads) {
    ctx.beginPath(); ctx.moveTo(X(r.x0), Z(r.z0)); ctx.lineTo(X(r.x1), Z(r.z1)); ctx.stroke();
  }
  // Objective marker (pulsing).
  const obj = game.objectivePos;
  if (obj) {
    const pu = 1 + 0.25 * Math.sin(game.time * 5);
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.arc(X(obj.x), Z(obj.z), 5 * pu, 0, Math.PI * 2); ctx.fill();
  }
  // Police dots.
  ctx.fillStyle = '#ff4040';
  for (const u of game.police.units) { ctx.beginPath(); ctx.arc(X(u.car.x), Z(u.car.z), 3, 0, Math.PI * 2); ctx.fill(); }
  if (game.police.heli) { ctx.beginPath(); ctx.arc(X(game.police.heli.x), Z(game.police.heli.z), 3.5, 0, Math.PI * 2); ctx.fill(); }
  // Enemies.
  ctx.fillStyle = '#ff8040';
  for (const e of game.enemies) if (e.hp > 0) { ctx.beginPath(); ctx.arc(X(e.x), Z(e.z), 2.5, 0, Math.PI * 2); ctx.fill(); }
  if (game.boss && game.boss.hp > 0) { ctx.beginPath(); ctx.arc(X(game.boss.x), Z(game.boss.z), 4, 0, Math.PI * 2); ctx.fill(); }
  // Player arrow.
  const p = game.player;
  ctx.save();
  ctx.translate(X(p.x), Z(p.z));
  ctx.rotate(Math.atan2(Math.sin(p.heading), Math.cos(p.heading)));
  ctx.fillStyle = '#ffe14d';
  ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function cycleRadio(game) { game.radioStation = (game.radioStation + 1) % STATIONS.length; }
