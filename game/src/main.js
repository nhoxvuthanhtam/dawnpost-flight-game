// DAWNPOST — boot and the one loop. The world advances in fixed steps so the
// flight feels the same on every machine; the renderer and the HUD paint
// what is there. With ?shot=<name> the game stages one framed moment of
// itself instead, paints it twice, and sets window.__shotReady.

import { createAudio } from './audio.js';
import { BEST_KEY, STEP } from './config.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createRenderer } from './renderer.js';
import { stageShot } from './shots.js';
import { createWorld } from './world.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const renderer = createRenderer(glCanvas);
const hud = createHud(hudCanvas);
const audio = createAudio();
const input = createInput(window);
const world = createWorld(renderer, audio);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Private windows: the best score lasts the visit.
  }
}

world.setBest(readBest());
let savedBest = world.best;

// Sound starts on the first gesture, and the hangar keys pick a sortie.
window.addEventListener('keydown', (event) => {
  audio.unlock();
  if (world.screen !== 'title') return;
  if (event.code.startsWith('Digit')) {
    const n = Number.parseInt(event.code.slice(5), 10);
    if (n >= 1 && n <= 4) world.selectSortie(n - 1);
  }
  if (event.code === 'ArrowDown') world.selectSortie(world.hudState().selectedSortie + 1);
  if (event.code === 'ArrowUp') world.selectSortie(world.hudState().selectedSortie - 1);
});
window.addEventListener('mousedown', () => audio.unlock());
window.addEventListener('resize', () => {
  renderer.resize();
  hud.resize();
});
renderer.resize();
hud.resize();

function paint(frameDt = 0) {
  const aspect = renderer.resize();
  world.render(aspect, frameDt);
  hud.draw(world.hudState());
}

if (shot) {
  stageShot(shot, world);
  let painted = 0;
  const paintShot = () => {
    paint();
    painted += 1;
    if (painted < 3) requestAnimationFrame(paintShot);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paintShot);
} else {
  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    accumulator += elapsed;
    while (accumulator >= STEP) {
      world.step(STEP, input);
      accumulator -= STEP;
    }
    if (world.best !== savedBest) {
      savedBest = world.best;
      saveBest(savedBest);
    }
    paint(elapsed);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
