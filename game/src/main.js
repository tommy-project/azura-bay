// Azura Bay browser boot: canvas, input wiring, start screen, staged shots.
// The game's input object is the single control surface; the automated
// playtest drives it through window.__game, exactly like a human would.
import { Game } from './game.js';
import { cycleRadio } from './hud.js';

const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__game = game;

function fit() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  game.viewW = canvas.width; game.viewH = canvas.height;
}
window.addEventListener('resize', fit);
fit();

const input = game.input;
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
};
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { input.handbrake = true; e.preventDefault(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.sprint = true;
  if (KEYMAP[e.code]) { input[KEYMAP[e.code]] = true; e.preventDefault(); }
  if (e.code === 'KeyF') input.interact = true;
  if (e.code === 'KeyR') cycleRadio(game);
  if (e.code === 'Enter' && !game.started) {
    document.getElementById('start-screen').style.display = 'none';
    game.start();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') input.handbrake = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.sprint = false;
  if (KEYMAP[e.code]) input[KEYMAP[e.code]] = false;
});
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  input.mouseX = e.clientX - r.left; input.mouseY = e.clientY - r.top;
});
canvas.addEventListener('mousedown', (e) => {
  input.fire = true; input.mouseDown = true;
  const r = canvas.getBoundingClientRect();
  input.mouseX = e.clientX - r.left; input.mouseY = e.clientY - r.top;
  if (!game.started) {
    document.getElementById('start-screen').style.display = 'none';
    game.start();
  }
});
window.addEventListener('mouseup', () => { input.fire = false; input.mouseDown = false; });
document.getElementById('start-screen').addEventListener('click', () => {
  document.getElementById('start-screen').style.display = 'none';
  game.start();
});

// Staged screenshots: ?shot=1..4 renders one frozen frame and signals ready.
const params = new URLSearchParams(location.search);
const shot = parseInt(params.get('shot') || '0', 10);
if (shot >= 1 && shot <= 4) {
  document.getElementById('start-screen').style.display = 'none';
  game.stageShot(shot);
  window.__shotReady = true;
} else {
  game.run();
}
