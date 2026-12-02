// Keyboard and pointer input. Held keys give steering and throttle; one-shot
// presses (start, pause, respawn, track choice) are queued as bit flags and
// taken once by the loop, so a press between two frames is never lost.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESPAWN = 4;
export const ACTION_TRACK_1 = 8;
export const ACTION_TRACK_2 = 16;
export const ACTION_TRACK_3 = 32;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const BOOST = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESPAWN = new Set(['KeyR']);
const TRACK_KEYS = new Map([['Digit1', ACTION_TRACK_1], ['Digit2', ACTION_TRACK_2], ['Digit3', ACTION_TRACK_3]]);

export function createInput() {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let boost = false;
  let actions = 0;
  let pointerX = 0;
  let pointerY = 0;
  let pointerClicked = false;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (BOOST.has(event.code)) {
      boost = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESPAWN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESPAWN;
    } else if (TRACK_KEYS.has(event.code)) {
      if (!event.repeat) actions |= TRACK_KEYS.get(event.code);
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (BOOST.has(event.code)) boost = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    boost = false;
  });
  window.addEventListener('pointermove', (event) => {
    pointerX = event.clientX;
    pointerY = event.clientY;
  });
  window.addEventListener('pointerdown', (event) => {
    pointerX = event.clientX;
    pointerY = event.clientY;
    pointerClicked = true;
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    steer() {
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    /** 1 for throttle, -1 for brake/reverse, 0 for coasting. */
    throttle() {
      return (up ? 1 : 0) - (down ? 1 : 0);
    },
    boosting() {
      return boost;
    },
    /** One-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last pointer position in CSS pixels, and whether it clicked since last read. */
    takePointer() {
      const clicked = pointerClicked;
      pointerClicked = false;
      return { x: pointerX, y: pointerY, clicked };
    },
  };
}
