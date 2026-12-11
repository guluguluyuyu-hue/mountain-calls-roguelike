// Keyboard and pointer input. Movement keys give a direction (8-way: arrows, WASD, vi
// keys hjkl and diagonals yubn); one-shot presses (confirm, pause, eat, use, wait, the
// encounter choices, new seed) are queued as bit flags and taken once by the loop, so a
// press between two frames is never lost and never counted twice. Keys mean different
// things on different screens (E eats while playing and does nothing on the title
// screen; N is a diagonal step while playing and a new seed on the end screen); the
// loop reads only the flags its screen uses.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_EAT = 4;
export const ACTION_USE = 8;
export const ACTION_NEW = 16;
export const ACTION_RETRY = 32;
export const ACTION_FIGHT = 64;
export const ACTION_FOOD = 128;
export const ACTION_RETREAT = 256;
export const ACTION_WAIT = 512;

const MOVES = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0], KeyH: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0], KeyL: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1], KeyK: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1], KeyJ: [0, 1],
  KeyY: [-1, -1], KeyU: [1, -1], KeyB: [-1, 1], KeyC: [1, 1],
};

const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let actions = 0;
  let held = null;
  let pressed = null;

  window.addEventListener('keydown', (event) => {
    if (MOVES[event.code]) {
      held = MOVES[event.code];
      if (!event.repeat) pressed = MOVES[event.code];
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyE') {
      if (!event.repeat) actions |= ACTION_EAT;
    } else if (event.code === 'KeyT') {
      if (!event.repeat) actions |= ACTION_USE | ACTION_FOOD;
    } else if (event.code === 'KeyF') {
      if (!event.repeat) actions |= ACTION_FIGHT;
    } else if (event.code === 'KeyR') {
      if (!event.repeat) actions |= ACTION_RETREAT | ACTION_RETRY;
    } else if (event.code === 'KeyN') {
      if (!event.repeat) actions |= ACTION_NEW;
    } else if (event.code === 'Period' || event.code === 'Numpad5') {
      if (!event.repeat) actions |= ACTION_WAIT;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (MOVES[event.code] && held === MOVES[event.code]) held = null;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    held = null;
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The held movement direction, or null. */
    direction() {
      return held;
    },
    /** The direction of the latest non-repeat movement keydown, once, or null. */
    takePressed() {
      const taken = pressed;
      pressed = null;
      return taken;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
