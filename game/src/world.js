// The game's rules and state, with no drawing and no browser in it: the seeded pass of
// nine regions, the quest, the clue, the gear-gated passes, the creatures, the encounters
// with a real choice, hunger, the changed pass on the way back, and death and victory.
// step() takes one player action and returns what happened as bit flags, so the caller
// can react without the world knowing about screens or sound. Nothing here allocates
// after createWorld returns except the log's short strings.

import { CREATURES, GATES, GEAR, MAP, PLAYER, REGIONS, SIGHT, WEAPONS } from './config.js';
import { createRandom, pick, rollInt } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_PICKUP = 2;
export const EVENT_QUEST = 4;
export const EVENT_OVER = 8;
export const EVENT_PROMPT = 16;

export const QUEST_TYPES = ['relic', 'curse', 'beast'];

const TILES_WALK = new Set(['.', ',', '*', '?', '!', '$', '&', 'H']);
const DIRS8 = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];
const DIRS4 = [[0, -1], [-1, 0], [1, 0], [0, 1]];

/** Snake order through the 3x3 grid: region index -> [row, col]. */
const SNAKE = [[0, 0], [0, 1], [0, 2], [1, 2], [1, 1], [1, 0], [2, 0], [2, 1], [2, 2]];

/** Region rect: [x0, y0, x1, y1] inclusive, in grid cells. */
function regionRect(index) {
  const [r, c] = SNAKE[index];
  return [c * 21 + 1, r * 10 + 1, c * 21 + 19, r * 10 + 8];
}

function regionAt(x, y) {
  const col = Math.max(0, Math.min(2, Math.floor((x - 1) / 21)));
  const row = Math.max(0, Math.min(2, Math.floor((y - 1) / 10)));
  for (let index = 0; index < 9; index += 1) {
    if (SNAKE[index][0] === row && SNAKE[index][1] === col) return index;
  }
  return 0;
}

function questText(type) {
  if (type === 'relic') {
    return {
      name: 'Recover the Relic',
      objective: 'Recover the Bell of Dawn in Region 9, then come home.',
      clue: 'The Bell of Dawn waits in Region 9. Crampons, a lantern and rope will carry you past the ice, the dark and the chasm.',
      doneLine: 'You lift the Bell of Dawn. It rings once, low, like the mountain clearing its throat.',
      winLine: 'You carried the Bell of Dawn home. The pass is quiet behind you.',
    };
  }
  if (type === 'curse') {
    return {
      name: 'Break the Curse',
      objective: 'Break the curse at the summit shrine (Region 9), then come home.',
      clue: 'The shrine in Region 9 holds the curse. Break it with the Sunward Charm, kept in Region 7.',
      doneLine: 'The Sunward Charm flares. The cold lets go of the shrine all at once.',
      winLine: 'The curse is broken. The pass is quiet behind you.',
    };
  }
  return {
    name: 'Drive Out the Beast',
    objective: 'Drive out the Beast of the Peak (Region 9), then come home.',
    clue: 'The Beast of the Peak dens in Region 9. Only the Iron Axe from Region 7 will bite it.',
    doneLine: 'The Beast flees down the far slope, howling. The peak is yours.',
    winLine: 'The Beast is gone. The pass is quiet behind you.',
  };
}

export function createWorld(seed) {
  const random = createRandom(seed);
  const questType = QUEST_TYPES[(Math.imul(seed | 0, 2654435761) >>> 0) % 3];
  const quest = { type: questType, ...questText(questType), done: false };

  // ---- map generation -------------------------------------------------------
  const grid = [];
  for (let y = 0; y < MAP.rows; y += 1) grid.push(new Array(MAP.cols).fill('#'));

  // Carve the nine region rooms.
  for (let index = 0; index < 9; index += 1) {
    const [x0, y0, x1, y1] = regionRect(index);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) grid[y][x] = '.';
    }
  }

  // Corridors between consecutive regions on the snake; the wall cell can be a gate.
  const corridors = [];
  const gates = [];
  for (let step = 0; step < 8; step += 1) {
    const [r0, c0] = SNAKE[step];
    const [r1, c1] = SNAKE[step + 1];
    const gateDef = GATES.find((g) => g.from === step && g.to === step + 1) ?? null;
    const cells = [];
    let gateCell = null;
    if (r0 === r1) {
      // Horizontal neighbours: the wall column between them.
      const wallX = (Math.max(c0, c1)) * 21;
      const gy = r0 * 10 + 2 + rollInt(random, 6);
      for (let x = Math.min(c0, c1) * 21 + 19; x <= Math.max(c0, c1) * 21 + 1; x += 1) {
        cells.push([x, gy]);
        if (x === wallX) gateCell = [x, gy];
      }
    } else {
      // Vertical neighbours: the wall row between them.
      const wallY = (Math.max(r0, r1)) * 10;
      const gx = c0 * 21 + 2 + rollInt(random, 17);
      for (let y = Math.min(r0, r1) * 10 + 8; y <= Math.max(r0, r1) * 10 + 1; y += 1) {
        cells.push([gx, y]);
        if (y === wallY) gateCell = [gx, y];
      }
    }
    for (const [x, y] of cells) grid[y][x] = '.';
    if (gateDef !== null && gateCell !== null) {
      const [gx, gy] = gateCell;
      grid[gy][gx] = 'D';
      gates.push({ x: gx, y: gy, kind: gateDef.kind, gear: gateDef.gear, label: gateDef.label, from: step, to: step + 1, open: false });
    }
    corridors.push({ from: step, to: step + 1, cells });
  }

  function randomFloorIn(region) {
    const [x0, y0, x1, y1] = regionRect(region);
    for (let tries = 0; tries < 200; tries += 1) {
      const x = x0 + rollInt(random, x1 - x0 + 1);
      const y = y0 + rollInt(random, y1 - y0 + 1);
      if (grid[y][x] === '.') return [x, y];
    }
    return [x0 + 1, y0 + 1];
  }

  function scatterTheme() {
    const counts = { pine: ['T', 8], meadow: ['T', 3], scree: ['^', 6], ice: ['~', 4], dark: ['^', 4], ridge: ['^', 6], shrine: ['^', 2], cwm: ['*', 6], peak: ['^', 8] };
    for (let index = 0; index < 9; index += 1) {
      const [glyph, count] = counts[REGIONS[index].theme];
      for (let n = 0; n < count; n += 1) {
        const [x, y] = randomFloorIn(index);
        grid[y][x] = glyph;
      }
      if (index >= 5) {
        for (let n = 0; n < 3; n += 1) {
          const [x, y] = randomFloorIn(index);
          grid[y][x] = '*';
        }
      }
    }
  }

  function floodOk(fromX, fromY) {
    const seen = new Set([`${fromX},${fromY}`]);
    const queue = [[fromX, fromY]];
    while (queue.length > 0) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MAP.cols || ny >= MAP.rows) continue;
        const key = `${nx},${ny}`;
        if (seen.has(key)) continue;
        const tile = grid[ny][nx];
        if (tile === '#' || tile === 'T' || tile === '^' || tile === '~' || tile === 'X' || tile === '%') continue;
        seen.add(key);
        queue.push([nx, ny]);
      }
    }
    // Every region room must be reachable from the trailhead.
    for (let index = 0; index < 9; index += 1) {
      const [x0, y0, x1, y1] = regionRect(index);
      let reached = false;
      for (let y = y0; y <= y1 && !reached; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          if (grid[y][x] !== '#' && seen.has(`${x},${y}`)) { reached = true; break; }
        }
      }
      if (!reached) return false;
    }
    return true;
  }

  // Scatter theme tiles, retrying until the whole pass stays connected.
  const [startX, startY] = randomFloorIn(0);
  let connected = false;
  for (let attempt = 0; attempt < 24 && !connected; attempt += 1) {
    // Wipe the previous scatter back to floor (rooms only, never corridors or gates).
    for (let index = 0; index < 9; index += 1) {
      const [x0, y0, x1, y1] = regionRect(index);
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) if (grid[y][x] !== '.') grid[y][x] = '.';
      }
    }
    scatterTheme();
    connected = floodOk(startX, startY);
  }
  if (!connected) {
    // Last resort: bare rooms, always connected.
    for (let index = 0; index < 9; index += 1) {
      const [x0, y0, x1, y1] = regionRect(index);
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) grid[y][x] = '.';
      }
    }
  }

  // ---- fixed features -------------------------------------------------------
  grid[startY][startX] = 'H';
  const trailhead = { x: startX, y: startY };

  const [clueX, clueY] = randomFloorIn(1);
  grid[clueY][clueX] = '?';
  const clueStone = { x: clueX, y: clueY, read: false };

  const [shrineX, shrineY] = randomFloorIn(8);
  grid[shrineY][shrineX] = '%';
  const shrine = { x: shrineX, y: shrineY, broken: false };

  const items = [];
  let itemId = 0;
  function placeItem(kind, region, gearKind) {
    const [x, y] = randomFloorIn(region);
    const item = { id: itemId, kind, gear: gearKind ?? null, x, y, taken: false };
    itemId += 1;
    items.push(item);
    grid[y][x] = kind === 'gear' ? '!' : kind === 'food' ? '$' : '&';
    return item;
  }
  for (const [key, def] of Object.entries(GEAR)) {
    if (key === 'charm' && questType !== 'curse') continue;
    placeItem('gear', def.region, key);
  }
  placeItem('food', 1);
  placeItem('food', 2);
  placeItem('food', 4);
  placeItem('food', 5);
  placeItem('food', 7);
  let relic = null;
  if (questType === 'relic') relic = placeItem('relic', 8);

  // ---- creatures ------------------------------------------------------------
  const creatures = [];
  let creatureId = 0;
  function spawnCreature(kind, region, homeX, homeY) {
    const [x, y] = homeX !== undefined ? [homeX, homeY] : randomFloorIn(region);
    const def = CREATURES[kind];
    const creature = { id: creatureId, kind, x, y, hp: def.hp, maxHp: def.hp, homeX: x, homeY: y, gone: false, acted: false };
    creatureId += 1;
    creatures.push(creature);
    return creature;
  }
  const spawnTable = {
    0: ['goat'],
    1: ['goat', 'wolf'],
    2: ['wolf'],
    3: ['wolf', 'bandit'],
    4: ['bandit'],
    5: ['wolf', 'bandit'],
    6: ['bandit', 'wolf'],
    7: ['bandit'],
    8: [],
  };
  for (let region = 0; region < 9; region += 1) {
    for (const kind of spawnTable[region]) spawnCreature(kind, region);
  }
  let beast = null;
  if (questType === 'beast') {
    const [bx, by] = randomFloorIn(8);
    beast = spawnCreature('beast', 8, bx, by);
  } else {
    spawnCreature('wolf', 8);
    spawnCreature('bandit', 8);
  }

  // ---- state ----------------------------------------------------------------
  const player = { x: startX, y: startY, hp: PLAYER.maxHp, rations: PLAYER.startRations, weapon: 'stick', gear: [] };
  const state = {
    seed,
    quest,
    grid,
    gates,
    corridors,
    items,
    creatures,
    trailhead,
    clueStone,
    shrine,
    relic,
    beast,
    player,
    phase: 'out',
    storm: false,
    changedBanner: false,
    turns: 0,
    kills: 0,
    regionsVisited: [0],
    pendingEncounter: null,
    engagedId: null,
    log: [
      'The mountain called. You answered.',
      `Quest: ${quest.name} — ${quest.objective}`,
      'Find the standing stone in Region 2. It tells the truth.',
    ],
    outcome: '',
    cause: '',
  };

  const seen = new Set();
  let visible = new Set();

  function tileAt(x, y) {
    if (x < 0 || y < 0 || x >= MAP.cols || y >= MAP.rows) return '#';
    return grid[y][x];
  }

  function creatureAt(x, y) {
    for (const creature of creatures) {
      if (!creature.gone && creature.x === x && creature.y === y) return creature;
    }
    return null;
  }

  function gateAt(x, y) {
    for (const gate of gates) if (gate.x === x && gate.y === y) return gate;
    return null;
  }

  function walkable(x, y) {
    const tile = tileAt(x, y);
    if (tile === 'D') {
      const gate = gateAt(x, y);
      return gate !== null && (gate.open || player.gear.includes(gate.gear));
    }
    return TILES_WALK.has(tile);
  }

  function hasGear(kind) {
    return player.gear.includes(kind);
  }

  function bestWeapon() {
    if (hasGear('axe')) return 'axe';
    if (hasGear('knife')) return 'knife';
    return 'stick';
  }

  function logLine(line) {
    state.log.push(line);
    if (state.log.length > 6) state.log.shift();
  }

  function regionName(index) {
    return `${index + 1} — ${REGIONS[index].name}`;
  }

  function currentRegion() {
    return regionAt(player.x, player.y);
  }

  function markRegion() {
    const region = currentRegion();
    if (!state.regionsVisited.includes(region)) state.regionsVisited.push(region);
  }

  /** Line of sight: every tile within radius the player can see, walls blocking beyond. */
  function computeVisibility() {
    visible = new Set();
    const radius = state.storm ? SIGHT.storm : SIGHT.normal;
    const { x: px, y: py } = player;
    for (let y = py - radius; y <= py + radius; y += 1) {
      for (let x = px - radius; x <= px + radius; x += 1) {
        if (x < 0 || y < 0 || x >= MAP.cols || y >= MAP.rows) continue;
        const dx = x - px;
        const dy = y - py;
        if (dx * dx + dy * dy > radius * radius) continue;
        // Bresenham: a wall between the player and the tile hides it.
        let blocked = false;
        let cx = px;
        let cy = py;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        for (let step = 1; step < steps; step += 1) {
          cx = px + Math.round((dx * step) / steps);
          cy = py + Math.round((dy * step) / steps);
          const tile = tileAt(cx, cy);
          if (tile === '#' || tile === 'T' || tile === '^') { blocked = true; break; }
        }
        if (!blocked) {
          visible.add(`${x},${y}`);
          seen.add(`${x},${y}`);
        }
      }
    }
  }

  function die(cause) {
    state.phase = 'dead';
    state.cause = cause;
    const region = currentRegion() + 1;
    const questState = quest.done ? 'The quest was done — the way home was all that was left' : 'The quest was unfinished';
    state.outcome = `${cause} in Region ${region} after ${state.turns} turns. ${questState}.`;
    logLine(`You died. ${cause}.`);
    return EVENT_OVER;
  }

  function win() {
    state.phase = 'won';
    state.outcome = `${quest.winLine} ${state.turns} turns, ${state.regionsVisited.length} of 9 regions crossed, ${state.kills} creatures driven off.`;
    logLine(quest.winLine);
    return EVENT_OVER;
  }

  function checkDeath() {
    if (player.hp <= 0 && state.phase !== 'dead') return die(state.cause || 'Your strength gave out on the mountain');
    return 0;
  }

  /** The pass changes behind the player once the quest is done. */
  function changeThePass() {
    state.phase = 'back';
    state.storm = true;
    state.changedBanner = true;
    // An avalanche seals the middle pass (the corridor between regions 4 and 5).
    const middle = corridors.find((c) => c.from === 3 && c.to === 4);
    if (middle) {
      for (const [x, y] of middle.cells) {
        if (grid[y][x] === '.') grid[y][x] = 'X';
      }
    }
    // The slide uncovers a goat track: a new corridor between regions 6 and 1
    // (the snake's regions 5 and 0), across the wall row between their rows.
    const rTop = Math.min(SNAKE[5][0], SNAKE[0][0]);
    const rBottom = Math.max(SNAKE[5][0], SNAKE[0][0]);
    const gx = SNAKE[5][1] * 21 + 2 + rollInt(random, 17);
    for (let y = rTop * 10 + 8; y <= rBottom * 10 + 1; y += 1) {
      if (grid[y][gx] === '#') grid[y][gx] = '.';
    }
    corridors.push({ from: 5, to: 0, cells: [], goatTrack: true });
    // Rubble scatters across the high ground; never seal the way home.
    for (const region of [7, 8]) {
      for (let n = 0; n < 3; n += 1) {
        const [x, y] = randomFloorIn(region);
        if (grid[y][x] === '.') grid[y][x] = 'X';
      }
    }
    if (!floodOk(player.x, player.y)) {
      // The rubble cut the way home: clear it back.
      for (let y = 0; y < MAP.rows; y += 1) {
        for (let x = 0; x < MAP.cols; x += 1) {
          if (grid[y][x] === 'X') grid[y][x] = '.';
        }
      }
      // Re-seal only the avalanche corridor.
      if (middle) {
        for (const [x, y] of middle.cells) grid[y][x] = 'X';
      }
    }
    spawnCreature('wraith', 6);
    spawnCreature('wraith', 7);
    logLine('THE PASS HAS CHANGED — an avalanche seals the middle pass; a goat track opens below the ridge. The mountain stirs.');
    computeVisibility();
  }

  function completeQuest() {
    quest.done = true;
    logLine(quest.doneLine);
    changeThePass();
    return EVENT_QUEST;
  }

  function attackCreature(creature) {
    let events = 0;
    const def = CREATURES[creature.kind];
    if (creature.kind === 'beast' && player.weapon !== 'axe') {
      logLine('Your stick glances off its hide — only the Iron Axe bites the Beast.');
      return events;
    }
    const damage = WEAPONS[player.weapon].damage;
    creature.hp -= damage;
    logLine(`You strike the ${def.name} with your ${WEAPONS[player.weapon].name.toLowerCase()} (${damage}).`);
    if (creature.hp <= 0) {
      creature.gone = true;
      state.kills += 1;
      if (creature.kind === 'beast') {
        logLine('The Beast flees down the far slope, howling.');
        events |= completeQuest();
      } else {
        logLine(`The ${def.name} is driven off.`);
      }
      if (state.engagedId === creature.id) state.engagedId = null;
      return events;
    }
    // It answers — and that answer is its move for the turn, so it does not hit
    // again when the creatures take their turn.
    state.engagedId = creature.id;
    creature.acted = true;
    player.hp -= def.damage;
    logLine(`The ${def.name} hits you back (${def.damage}).`);
    events |= EVENT_HIT;
    if (player.hp <= 0) {
      state.cause = `Slain by ${def.name === 'Beast of the Peak' ? 'the Beast of the Peak' : `a ${def.name}`}`;
      events |= die(state.cause);
    }
    return events;
  }

  function shooGoat(creature) {
    const options = [];
    for (const [dx, dy] of DIRS8) {
      const nx = creature.x + dx;
      const ny = creature.y + dy;
      if (walkable(nx, ny) && creatureAt(nx, ny) === null && !(nx === player.x && ny === player.y)) options.push([nx, ny]);
    }
    if (options.length > 0) {
      const [nx, ny] = pick(random, options);
      creature.x = nx;
      creature.y = ny;
      logLine('The goat steps aside, unimpressed.');
    } else {
      logLine('The goat will not budge.');
    }
  }

  function openGate(gate) {
    if (player.gear.includes(gate.gear)) {
      gate.open = true;
      grid[gate.y][gate.x] = '.';
      logLine(`Your ${GEAR[gate.gear].name.toLowerCase()} carries you through ${gate.label}.`);
      return true;
    }
    logLine(`${gate.label[0].toUpperCase() + gate.label.slice(1)} bars the way — you need ${GEAR[gate.gear].name.toLowerCase()} to pass.`);
    return false;
  }

  function pickupAt(x, y) {
    let events = 0;
    for (const item of items) {
      if (item.taken || item.x !== x || item.y !== y) continue;
      item.taken = true;
      grid[y][x] = '.';
      if (item.kind === 'gear') {
        player.gear.push(item.gear);
        player.weapon = bestWeapon();
        logLine(GEAR[item.gear].line);
      } else if (item.kind === 'food') {
        player.rations += 5;
        logLine('A food cache: +5 rations. The shepherds provide.');
      } else if (item.kind === 'relic') {
        events |= completeQuest();
      }
      events |= EVENT_PICKUP;
    }
    return events;
  }

  function readClueIfNear() {
    if (clueStone.read) return;
    if (Math.max(Math.abs(player.x - clueStone.x), Math.abs(player.y - clueStone.y)) <= 1) {
      clueStone.read = true;
      logLine(`You read the standing stone: “${quest.clue}”`);
    }
  }

  function openEncounterIfAdjacent() {
    if (state.pendingEncounter !== null || state.phase !== 'out' && state.phase !== 'back') return 0;
    let best = null;
    let bestDist = Infinity;
    for (const creature of creatures) {
      if (creature.gone || !CREATURES[creature.kind].hostile) continue;
      if (state.engagedId === creature.id) continue;
      const dist = Math.max(Math.abs(creature.x - player.x), Math.abs(creature.y - player.y));
      if (dist === 1 && dist < bestDist) {
        best = creature;
        bestDist = dist;
      }
    }
    if (best !== null) {
      state.pendingEncounter = best.id;
      logLine(CREATURES[best.kind].line);
      return EVENT_PROMPT;
    }
    return 0;
  }

  /** Breadth-first path over walkable terrain; `avoid` (a set of "x,y" keys) marks
   * cells to route around — creatures, so the path walks past trouble instead of
   * through it. Creatures are stepped around by the caller when no route avoids them. */
  function findPath(sx, sy, tx, ty, avoid) {
    if (sx === tx && sy === ty) return [];
    const key = (x, y) => `${x},${y}`;
    const prev = new Map([[key(sx, sy), null]]);
    const queue = [[sx, sy]];
    while (queue.length > 0) {
      const [x, y] = queue.shift();
      for (const [dx, dy] of DIRS8) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MAP.cols || ny >= MAP.rows) continue;
        if (prev.has(key(nx, ny))) continue;
        if (avoid !== undefined && avoid !== null && avoid.has(key(nx, ny))) continue;
        if (!walkable(nx, ny)) continue;
        prev.set(key(nx, ny), [x, y, dx, dy]);
        if (nx === tx && ny === ty) {
          const steps = [];
          let cx = nx;
          let cy = ny;
          while (!(cx === sx && cy === sy)) {
            const [px, py, pdx, pdy] = prev.get(key(cx, cy));
            steps.unshift([pdx, pdy]);
            cx = px;
            cy = py;
          }
          return steps;
        }
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  function creatureTurn() {
    for (const creature of creatures) {
      if (creature.gone || creature.acted || state.phase === 'dead' || state.phase === 'won') continue;
      const def = CREATURES[creature.kind];
      const dist = Math.max(Math.abs(creature.x - player.x), Math.abs(creature.y - player.y));
      if (def.hostile && dist === 1) {
        player.hp -= def.damage;
        logLine(`The ${def.name} hits you (${def.damage}).`);
        if (player.hp <= 0) {
          state.cause = `Slain by ${def.name === 'Beast of the Peak' ? 'the Beast of the Peak' : `a ${def.name}`}`;
          die(state.cause);
          return;
        }
        continue;
      }
      // Chase, wander, or (for the Beast) hold its den. Creatures hold their ground
      // until the player comes close: the pass is crossed by walking around trouble,
      // not by fighting everything in it.
      let step = null;
      if (def.hostile && dist <= 3) {
        let bestDist = dist;
        for (const [dx, dy] of DIRS8) {
          const nx = creature.x + dx;
          const ny = creature.y + dy;
          if (!walkable(nx, ny) || creatureAt(nx, ny) !== null) continue;
          if (nx === player.x && ny === player.y) continue;
          const nd = Math.max(Math.abs(nx - player.x), Math.abs(ny - player.y));
          if (nd < bestDist) {
            bestDist = nd;
            step = [dx, dy];
          }
        }
      } else if (creature.kind === 'beast') {
        const homeDist = Math.max(Math.abs(creature.x - creature.homeX), Math.abs(creature.y - creature.homeY));
        if (homeDist > 3) {
          step = [Math.sign(creature.homeX - creature.x), Math.sign(creature.homeY - creature.y)];
          if (!walkable(creature.x + step[0], creature.y + step[1])) step = null;
        }
      }
      if (step === null && !(def.hostile && dist <= 3)) {
        const options = [];
        for (const [dx, dy] of DIRS8) {
          const nx = creature.x + dx;
          const ny = creature.y + dy;
          if (walkable(nx, ny) && creatureAt(nx, ny) === null && !(nx === player.x && ny === player.y)) options.push([dx, dy]);
        }
        if (options.length > 0) step = pick(random, options);
      }
      if (step !== null) {
        creature.x += step[0];
        creature.y += step[1];
      }
    }
  }

  let hungerTick = 0;
  let starveTick = 0;
  function hungerTurn() {
    if (state.phase === 'dead' || state.phase === 'won') return;
    hungerTick += 1;
    if (hungerTick >= PLAYER.hungerEvery) {
      hungerTick = 0;
      if (player.rations > 0) {
        player.rations -= 1;
        if (player.rations === 0) logLine('Your pack is empty. Hunger will follow.');
      }
    }
    if (player.rations === 0) {
      starveTick += 1;
      if (starveTick >= PLAYER.starveEvery) {
        starveTick = 0;
        player.hp -= 1;
        logLine('Hunger gnaws at you (-1).');
        if (player.hp <= 0) {
          state.cause = 'Starved on the mountain';
          die(state.cause);
        }
      }
    } else {
      starveTick = 0;
    }
  }

  /** After the player's action: creatures move, hunger ticks, sights refresh. */
  function endTurn() {
    if (state.phase === 'dead' || state.phase === 'won') return;
    state.turns += 1;
    creatureTurn();
    if (state.phase === 'dead' || state.phase === 'won') return;
    hungerTurn();
    if (state.phase === 'dead') return;
    markRegion();
    computeVisibility();
  }

  function movePlayer(dx, dy) {
    let events = 0;
    const nx = player.x + dx;
    const ny = player.y + dy;
    const tile = tileAt(nx, ny);
    const creature = creatureAt(nx, ny);
    if (creature !== null) {
      if (creature.kind === 'goat') {
        shooGoat(creature);
        endTurn();
        return events;
      }
      events |= attackCreature(creature);
      if (state.phase === 'dead') return events | EVENT_OVER;
      endTurn();
      return events;
    }
    if (tile === 'D') {
      const gate = gateAt(nx, ny);
      if (gate !== null && !gate.open) {
        if (openGate(gate)) {
          player.x = nx;
          player.y = ny;
          markRegion();
          readClueIfNear();
          endTurn();
        }
        return events;
      }
    }
    if (!walkable(nx, ny)) return events;
    player.x = nx;
    player.y = ny;
    markRegion();
    events |= pickupAt(nx, ny);
    if (state.phase === 'back' || state.phase === 'won') {
      if (state.phase === 'won') return events | EVENT_OVER;
    }
    readClueIfNear();
    if (state.phase === 'back' && nx === trailhead.x && ny === trailhead.y) {
      events |= win();
      return events;
    }
    events |= openEncounterIfAdjacent();
    // Stepping away from an engaged creature clears the engagement.
    if (state.engagedId !== null) {
      const engaged = creatures.find((c) => c.id === state.engagedId);
      if (!engaged || engaged.gone || Math.max(Math.abs(engaged.x - player.x), Math.abs(engaged.y - player.y)) > 1) {
        state.engagedId = null;
      }
    }
    endTurn();
    return events;
  }

  function chooseEncounter(choice) {
    let events = 0;
    const creature = creatures.find((c) => c.id === state.pendingEncounter);
    state.pendingEncounter = null;
    if (!creature || creature.gone) return events;
    const def = CREATURES[creature.kind];
    if (choice === 'fight') {
      events |= attackCreature(creature);
      if (state.phase === 'dead') return events | EVENT_OVER;
    } else if (choice === 'food') {
      if (player.rations <= 0) {
        logLine('No rations left to throw.');
        state.pendingEncounter = creature.id;
        return events;
      }
      player.rations -= 1;
      creature.gone = true;
      logLine(`You throw food. The ${def.name} takes it and melts into the pines.`);
      if (state.engagedId === creature.id) state.engagedId = null;
    } else if (choice === 'retreat') {
      // Fall back as far as the ground allows (up to two steps): one step only
      // leaves the creature on your heels.
      let moved = false;
      for (let leg = 0; leg < 2; leg += 1) {
        let best = null;
        let bestDist = -1;
        for (const [dx, dy] of DIRS8) {
          const nx = player.x + dx;
          const ny = player.y + dy;
          if (!walkable(nx, ny) || creatureAt(nx, ny) !== null) continue;
          const dist = Math.max(Math.abs(nx - creature.x), Math.abs(ny - creature.y));
          if (dist > bestDist) {
            bestDist = dist;
            best = [nx, ny];
          }
        }
        if (best === null || bestDist <= Math.max(Math.abs(player.x - creature.x), Math.abs(player.y - creature.y))) break;
        player.x = best[0];
        player.y = best[1];
        markRegion();
        moved = true;
      }
      logLine(moved ? `You fall back from the ${def.name}.` : `Nowhere to fall back to — the ${def.name} has you cornered.`);
      if (state.engagedId === creature.id) state.engagedId = null;
    }
    endTurn();
    return events;
  }

  function eat() {
    if (player.rations <= 0) {
      logLine('Nothing left to eat.');
      return 0;
    }
    if (player.hp >= PLAYER.maxHp) {
      logLine('You are already hale. Save the food.');
      return 0;
    }
    player.rations -= 1;
    player.hp = Math.min(PLAYER.maxHp, player.hp + PLAYER.eatHeal);
    logLine(`You eat. (+${PLAYER.eatHeal} health)`);
    endTurn();
    return 0;
  }

  function use() {
    if (quest.type === 'curse' && !quest.done) {
      const near = Math.max(Math.abs(player.x - shrine.x), Math.abs(player.y - shrine.y)) <= 1;
      if (near) {
        if (hasGear('charm')) {
          shrine.broken = true;
          grid[shrine.y][shrine.x] = '.';
          const events = completeQuest();
          endTurn();
          return events;
        }
        logLine('The shrine’s cold bites at you — you need the Sunward Charm.');
        return 0;
      }
    }
    logLine('Nothing here answers.');
    return 0;
  }

  /**
   * One player action. `action` is { kind: 'move', dx, dy } | { kind: 'wait' } |
   * { kind: 'eat' } | { kind: 'use' } | { kind: 'choice', choice: 'fight'|'food'|'retreat' }.
   * While an encounter waits for a choice, only 'choice' acts.
   */
  function step(action) {
    if (state.phase === 'won' || state.phase === 'dead') return 0;
    // A new turn: every creature may act again.
    for (const creature of creatures) creature.acted = false;
    if (state.pendingEncounter !== null) {
      if (action.kind === 'choice') return chooseEncounter(action.choice);
      return 0;
    }
    if (action.kind === 'move') return movePlayer(action.dx, action.dy);
    if (action.kind === 'wait') {
      endTurn();
      return 0;
    }
    if (action.kind === 'eat') return eat();
    if (action.kind === 'use') return use();
    if (action.kind === 'choice') return 0;
    return 0;
  }

  computeVisibility();
  markRegion();

  return {
    state,
    step,
    findPath,
    /** The whole pass is connected from the trailhead, gates counted as passable. */
    connected() {
      return floodOk(trailhead.x, trailhead.y);
    },
    tileAt,
    creatureAt,
    regionAt,
    regionName,
    regionCenter(index) {
      const [x0, y0, x1, y1] = regionRect(index);
      return [Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2)];
    },
    currentRegion,
    walkable,
    visible: () => visible,
    seen: () => seen,
    gearName: (kind) => GEAR[kind].name,
    gearLine: (kind) => GEAR[kind].line,
  };
}
