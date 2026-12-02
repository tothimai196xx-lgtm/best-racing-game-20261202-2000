// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and results.
//
// ?seed=N fixes the grid order and the decoration scatter. ?shot=start|play|end
// (with &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRASH, EVENT_FINISH, EVENT_LAP, EVENT_OFFTRACK } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESPAWN, ACTION_TRACK_1, ACTION_TRACK_2, ACTION_TRACK_3, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, 0);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput();
  let screen = SCREEN_TITLE;
  let selectedTrack = 0;
  let best = readBest();
  world.state.best = best;
  let accumulator = 0;
  let last = performance.now();
  let lastCountdownBeep = -1;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset(selectedTrack);
    world.state.best = best;
    accumulator = 0;
    screen = SCREEN_PLAY;
    lastCountdownBeep = -1;
    announce(`Racing on ${world.state.circuit.name}. Three laps.`);
  }

  function endRace() {
    screen = SCREEN_OVER;
    const me = world.player();
    if (me.bestLap > 0 && (best === 0 || me.bestLap < best)) {
      best = me.bestLap;
      world.state.best = best;
      saveBest(best);
    }
    audio.finish();
    announce(`Finished ${world.state.results.position} of 8. Best lap ${renderer.formatTime(me.bestLap)}.`);
  }

  /** Is the pointer inside this logical-area rectangle? The canvas fills the window. */
  function pointerIn(rect) {
    const pointer = input.takePointer();
    const scale = Math.min(canvas.width / 1280, canvas.height / 720);
    const offsetX = (canvas.width - 1280 * scale) / 2;
    const offsetY = (canvas.height - 720 * scale) / 2;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const lx = (pointer.x * dpr - offsetX) / scale;
    const ly = (pointer.y * dpr - offsetY) / scale;
    return { inside: lx >= rect.x && lx <= rect.x + rect.w && ly >= rect.y && ly <= rect.y + rect.h, clicked: pointer.clicked };
  }

  function handleTitleInput(actions) {
    if (actions & ACTION_TRACK_1) selectedTrack = 0;
    if (actions & ACTION_TRACK_2) selectedTrack = 1;
    if (actions & ACTION_TRACK_3) selectedTrack = 2;
    // Track cards: three 360x118 cards starting at x=(1280-1128)/2=76, y=240.
    for (let i = 0; i < 3; i += 1) {
      const hit = pointerIn({ x: 76 + i * 384, y: 240, w: 360, h: 118 });
      if (hit.clicked && hit.inside) selectedTrack = i;
    }
    const start = pointerIn({ x: 510, y: 520, w: 260, h: 62 });
    if ((actions & ACTION_CONFIRM) || (start.clicked && start.inside)) startRace();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (screen === SCREEN_TITLE) {
      handleTitleInput(actions);
      return;
    }
    if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) {
        screen = SCREEN_TITLE;
        announce('Choose a track.');
      }
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
    if (screen === SCREEN_PLAY && (actions & ACTION_RESPAWN)) world.respawnPlayer();
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The grid idles on the title screen: cars sit on the start line.
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const events = world.step(STEP, input.steer(), input.throttle(), input.boosting());
    if (events & EVENT_LAP) audio.lap();
    if (events & EVENT_CRASH) audio.crash();
    if (events & EVENT_OFFTRACK) audio.crash();
    if (events & EVENT_FINISH) endRace();
    const me = world.player();
    audio.engine(Math.min(1, Math.abs(me.speed) / 560), me.boosting);
    // Countdown beeps: one per light.
    if (!world.state.racing) {
      const light = Math.ceil(world.state.countdown);
      if (light !== lastCountdownBeep && light >= 1 && light <= 3) {
        lastCountdownBeep = light;
        audio.countdown(false);
      }
    } else if (lastCountdownBeep !== 0) {
      lastCountdownBeep = 0;
      audio.countdown(true);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, selectedTrack);
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

  announce('Basalt Tide Grand Prix. Choose a track, then press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
