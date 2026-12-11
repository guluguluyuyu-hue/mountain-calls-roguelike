// Boot and the one loop: the game is turn-based, so the loop only steps when the
// player acts — a held movement key repeats at a steady pace, a tap steps once. The
// game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the pass. ?shot=cover|clue|return|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. window.__game exposes the world for testing and debugging.
import { BEST_KEY } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import {
  ACTION_CONFIRM,
  ACTION_EAT,
  ACTION_FIGHT,
  ACTION_FOOD,
  ACTION_NEW,
  ACTION_PAUSE,
  ACTION_RETREAT,
  ACTION_RETRY,
  ACTION_USE,
  ACTION_WAIT,
  createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** Milliseconds between steps while a movement key is held. */
const HELD_REPEAT_MS = 150;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let world = createWorld(seed);
const renderer = createRenderer(canvas);

// Test and debug hook: the live world, its state and a way to start a fresh seed.
window.__game = {
  world: () => world,
  newSeed(next) {
    world = createWorld(next);
    return world;
  },
};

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
    // Storage can be off (private windows): the best run then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let lastMoveAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world = createWorld(seed);
    screen = SCREEN_PLAY;
    lastMoveAt = 0;
    announce(`Playing. Seed ${seed}. ${world.state.quest.name}.`);
  }

  function newSeedGame() {
    const next = Math.floor(createRandom(Date.now() & 0xffffffff)() * 4294967296);
    world = createWorld(next);
    screen = SCREEN_PLAY;
    lastMoveAt = 0;
    announce(`Playing. Seed ${next}. ${world.state.quest.name}.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.phase === 'won' && world.state.turns > best) {
      best = world.state.turns;
      saveBest(best);
    }
    announce(world.state.phase === 'won' ? `You came home. ${world.state.outcome}` : `The run ends. ${world.state.outcome}`);
  }

  function maybeEnd() {
    if ((world.state.phase === 'won' || world.state.phase === 'dead') && screen === SCREEN_PLAY) endGame();
  }

  function handleActions(now) {
    const actions = input.takeActions();
    const pressed = input.takePressed();
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (screen === SCREEN_OVER) {
      if (actions & ACTION_NEW) newSeedGame();
      else if (actions & ACTION_RETRY) startGame();
      else if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;

    // An open encounter takes one of its three choices, nothing else.
    if (world.state.pendingEncounter !== null) {
      if (actions & ACTION_FIGHT) world.step({ kind: 'choice', choice: 'fight' });
      else if (actions & ACTION_FOOD) world.step({ kind: 'choice', choice: 'food' });
      else if (actions & ACTION_RETREAT) world.step({ kind: 'choice', choice: 'retreat' });
      maybeEnd();
      return;
    }

    if (actions & ACTION_EAT) {
      world.step({ kind: 'eat' });
      maybeEnd();
      return;
    }
    if (actions & ACTION_USE) {
      world.step({ kind: 'use' });
      maybeEnd();
      return;
    }
    if (actions & ACTION_WAIT) {
      world.step({ kind: 'wait' });
      maybeEnd();
      return;
    }
    const held = input.direction();
    if (pressed !== null) {
      world.step({ kind: 'move', dx: pressed[0], dy: pressed[1] });
      lastMoveAt = now;
      maybeEnd();
    } else if (held !== null && now - lastMoveAt >= HELD_REPEAT_MS) {
      world.step({ kind: 'move', dx: held[0], dy: held[1] });
      lastMoveAt = now;
      maybeEnd();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    handleActions(now);
    renderer.draw(world, screen);
  }

  // Leaving the tab pauses a running game rather than letting it sit mid-climb.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('When the Mountain Calls. Press Enter to begin the climb.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
