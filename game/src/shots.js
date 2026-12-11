// The screenshot scenes behind ?shot=cover|clue|return|end. Each one plays the real
// rules forward from a fresh world for a fixed plan, steered by a simple autopilot that
// walks the pass with the world's own pathfinding, fights when it must, eats when it is
// hurt and reads the clue when it passes the stone — so every frame is what a real run
// looks like, and the same seed always gives the same frame.
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const DIRS8 = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];

/** Nearest hostile creature to the player, by Chebyshev distance. */
function nearestHostile(world) {
  const { state } = world;
  let best = null;
  let bestDist = Infinity;
  for (const creature of state.creatures) {
    if (creature.gone) continue;
    if (creature.kind === 'goat') continue;
    const dist = Math.max(Math.abs(creature.x - state.player.x), Math.abs(creature.y - state.player.y));
    if (dist < bestDist) {
      bestDist = dist;
      best = creature;
    }
  }
  return best;
}

/**
 * Walk the player toward (tx, ty) one real turn at a time: path with the world's own
 * findPath, bump-attack anything standing in the way, eat when hurt (unless `noEat`).
 * `mode` is 'fight' (always fight an encounter) or 'smart' (throw food at an ordinary
 * creature when rations allow — a ration is cheaper than a wound — and fight the
 * Beast, which no food will move). Returns true on arrival.
 */
function walkTo(world, tx, ty, maxSteps, mode, noEat) {
  const { state } = world;
  for (let step = 0; step < maxSteps; step += 1) {
    if (state.player.x === tx && state.player.y === ty) return true;
    if (state.phase === 'won' || state.phase === 'dead') return false;
    if (state.pendingEncounter !== null) {
      const foe = state.creatures.find((c) => c.id === state.pendingEncounter);
      const choice = mode === 'smart' && foe !== undefined && foe.kind !== 'beast' && state.player.rations > 5
        ? 'food'
        : 'fight';
      world.step({ kind: 'choice', choice });
      continue;
    }
    if (!noEat && state.player.hp <= 8 && state.player.rations > 0) {
      world.step({ kind: 'eat' });
      continue;
    }
    // Finish a fight already joined before walking on: leaving an engaged creature
    // lets it chase and hit the player for free.
    if (state.engagedId !== null) {
      const engaged = state.creatures.find((c) => c.id === state.engagedId);
      if (engaged && !engaged.gone && Math.max(Math.abs(engaged.x - state.player.x), Math.abs(engaged.y - state.player.y)) === 1) {
        world.step({ kind: 'move', dx: engaged.x - state.player.x, dy: engaged.y - state.player.y });
        continue;
      }
    }
    if (state.player.x === tx && state.player.y === ty) return true;
    // Route around creatures where the pass allows it; only push through one
    // when there is no way past.
    const avoid = new Set();
    for (const creature of state.creatures) {
      if (!creature.gone) avoid.add(`${creature.x},${creature.y}`);
    }
    let path = world.findPath(state.player.x, state.player.y, tx, ty, avoid);
    if (path === null) path = world.findPath(state.player.x, state.player.y, tx, ty);
    if (path === null || path.length === 0) return false;
    const [dx, dy] = path[0];
    world.step({ kind: 'move', dx, dy });
  }
  return state.player.x === tx && state.player.y === ty;
}

/** Walk to a floor cell next to (tx, ty) instead of onto it. */
function walkBeside(world, tx, ty, maxSteps, mode, noEat) {
  const { state } = world;
  let best = null;
  let bestDist = Infinity;
  for (const [dx, dy] of DIRS8) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (!world.walkable(nx, ny)) continue;
    if (world.creatureAt(nx, ny) !== null) continue;
    const dist = Math.abs(nx - state.player.x) + Math.abs(ny - state.player.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = [nx, ny];
    }
  }
  if (best === null) return false;
  return walkTo(world, best[0], best[1], maxSteps, mode, noEat);
}

/** Walk until an encounter prompt opens (or the step budget runs out). */
function walkUntilEncounter(world, maxSteps, mode) {
  const { state } = world;
  for (let step = 0; step < maxSteps; step += 1) {
    if (state.phase === 'won' || state.phase === 'dead') return false;
    if (state.pendingEncounter !== null) return true;
    const foe = nearestHostile(world);
    if (foe === null) return false;
    // Step toward a cell beside the foe; the prompt opens on arrival.
    if (Math.max(Math.abs(foe.x - state.player.x), Math.abs(foe.y - state.player.y)) === 1) return true;
    walkBeside(world, foe.x, foe.y, 1, mode, true);
  }
  return state.pendingEncounter !== null;
}

/** Play the whole quest through: clue, gear and food in pass order, then the summit. */
function doQuest(world) {
  const { state } = world;
  walkBeside(world, state.clueStone.x, state.clueStone.y, 400, 'smart', false);

  // Every pick-up in the order the pass crosses it: gear before the gate it opens,
  // food where the shepherds left it. Region order is pass order.
  const pickups = [...state.items]
    .filter((entry) => !entry.taken)
    .sort((a, b) => world.regionAt(a.x, a.y) - world.regionAt(b.x, b.y));
  for (const item of pickups) {
    if (state.phase === 'dead') return;
    if (item.taken) continue;
    walkTo(world, item.x, item.y, 500, 'smart', false);
  }

  if (state.quest.type === 'relic' && state.relic !== null) {
    walkTo(world, state.relic.x, state.relic.y, 600, 'smart', false);
  } else if (state.quest.type === 'curse') {
    walkBeside(world, state.shrine.x, state.shrine.y, 600, 'smart', false);
    world.step({ kind: 'use' });
  } else if (state.quest.type === 'beast' && state.beast !== null) {
    // Fight the Beast until it flees or the run ends. Anything else that crowds
    // the den gets food first: the Beast is the fight that matters.
    for (let round = 0; round < 200 && !state.beast.gone && state.phase !== 'dead'; round += 1) {
      if (state.pendingEncounter !== null) {
        const foe = state.creatures.find((c) => c.id === state.pendingEncounter);
        const choice = foe !== undefined && foe.kind !== 'beast' && state.player.rations > 0 ? 'food' : 'fight';
        world.step({ kind: 'choice', choice });
        continue;
      }
      if (state.player.hp <= 6 && state.player.rations > 0) {
        world.step({ kind: 'eat' });
        continue;
      }
      const dist = Math.max(Math.abs(state.beast.x - state.player.x), Math.abs(state.beast.y - state.player.y));
      if (dist === 1) {
        world.step({ kind: 'move', dx: state.beast.x - state.player.x, dy: state.beast.y - state.player.y });
      } else {
        walkBeside(world, state.beast.x, state.beast.y, 1, 'fight', false);
      }
    }
  }
}

/**
 * Set `world` to the named scene (cover, clue, return or end; any other name is cover)
 * and return the screen to draw over it.
 */
export function stageShot(name, world) {
  const { state } = world;
  if (name === 'clue') {
    walkBeside(world, state.clueStone.x, state.clueStone.y, 400, 'smart', false);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'return') {
    doQuest(world);
    if (state.phase === 'back') {
      // Walk a little of the way home through the changed pass.
      const [tx, ty] = world.regionCenter(6);
      walkTo(world, tx, ty, 120, 'smart', false);
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    // Reckless: take the gear the pass offers, then hunt every hostile and never eat,
    // until the mountain wins. A step that makes no progress waits instead, so the
    // run always spends turns — hunger alone will end a run that combat does not.
    const gearOrder = ['knife', 'crampons', 'lantern', 'rope', 'axe'];
    for (const kind of gearOrder) {
      const item = state.items.find((entry) => entry.kind === 'gear' && entry.gear === kind && !entry.taken);
      if (item && world.findPath(state.player.x, state.player.y, item.x, item.y) !== null) {
        walkTo(world, item.x, item.y, 500, 'fight', true);
      }
      if (state.phase === 'dead') return { screen: SCREEN_OVER };
    }
    for (let step = 0; step < 3000 && state.phase !== 'dead'; step += 1) {
      const before = [state.player.x, state.player.y, state.turns];
      if (state.pendingEncounter !== null) {
        world.step({ kind: 'choice', choice: 'fight' });
        continue;
      }
      const foe = nearestHostile(world);
      if (foe === null) {
        const region = world.currentRegion();
        const [tx, ty] = world.regionCenter(Math.min(8, region + 1));
        walkTo(world, tx, ty, 60, 'fight', true);
      } else {
        const dist = Math.max(Math.abs(foe.x - state.player.x), Math.abs(foe.y - state.player.y));
        if (dist === 1) {
          world.step({ kind: 'move', dx: foe.x - state.player.x, dy: foe.y - state.player.y });
        } else {
          walkBeside(world, foe.x, foe.y, 1, 'fight', true);
        }
      }
      // No progress and no turn spent (a wall, a shut gate): wait the turn out.
      if (state.player.x === before[0] && state.player.y === before[1] && state.turns === before[2] && state.pendingEncounter === null) {
        world.step({ kind: 'wait' });
      }
    }
    return { screen: state.phase === 'dead' ? SCREEN_OVER : SCREEN_PLAY };
  }
  // Cover: read the clue, take the crampons, and stop mid-encounter in the high pass.
  walkBeside(world, state.clueStone.x, state.clueStone.y, 400, 'smart', false);
  const crampons = state.items.find((entry) => entry.kind === 'gear' && entry.gear === 'crampons' && !entry.taken);
  if (crampons) walkTo(world, crampons.x, crampons.y, 500, 'smart', false);
  const [cx, cy] = world.regionCenter(2);
  walkTo(world, cx, cy, 300, 'smart', false);
  if (state.pendingEncounter === null) walkUntilEncounter(world, 400, 'smart');
  return { screen: SCREEN_PLAY };
}
