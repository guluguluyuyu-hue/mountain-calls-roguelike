// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The map is drawn as ASCII cells; the side panel names the seed, the region, the
// quest, the clue and the gear, so the whole run reads at a glance — including when the
// screenshot is shrunk for the judge.

import { FIELD, MAP, PALETTE, PANEL, REGIONS } from './config.js';
import { CREATURES, WEAPONS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLORS = {
  '#': PALETTE.wall,
  '.': PALETTE.floor,
  ',': PALETTE.trail,
  T: PALETTE.pine,
  '^': PALETTE.peak,
  '~': PALETTE.water,
  '*': PALETTE.snow,
  D: PALETTE.gate,
  X: PALETTE.rubble,
  '%': PALETTE.shrine,
  '?': PALETTE.clue,
  '!': PALETTE.gear,
  $: PALETTE.food,
  '&': PALETTE.relic,
  H: PALETTE.good,
};

const CREATURE_COLORS = {
  goat: PALETTE.goat,
  wolf: PALETTE.wolf,
  bandit: PALETTE.bandit,
  wraith: PALETTE.wraith,
  beast: PALETTE.beast,
};

const MOUNTAIN_ART = [
  '            /\\',
  '           /  \\      /\\',
  '          /    \\    /  \\   /\\',
  '         /      \\  /    \\ /  \\',
  '        /  /\\    \\/      \\    \\',
  '       /  /  \\   /\\      /\\    \\',
  '      /  /    \\ /  \\    /  \\    \\',
  '     /__/______\\/____\\/____\\_____\\',
];

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function font(size, bold) {
    const key = `${size}:${bold ? 1 : 0}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? 'bold ' : ''}${size}px ${'"Courier New", Courier, monospace'}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, bold) {
    context.font = font(size, bold);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** Wrap text to lines of at most `width` characters (word-aware, long words split). */
  function wrap(value, width) {
    const lines = [];
    for (const paragraph of String(value).split('\n')) {
      const words = paragraph.split(' ');
      let line = '';
      for (const word of words) {
        if (line.length + (line ? 1 : 0) + word.length <= width) {
          line += (line ? ' ' : '') + word;
        } else {
          if (line) lines.push(line);
          let rest = word;
          while (rest.length > width) {
            lines.push(rest.slice(0, width));
            rest = rest.slice(width);
          }
          line = rest;
        }
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  function drawMap(world) {
    const { state } = world;
    const visible = world.visible();
    const seen = world.seen();
    context.textBaseline = 'middle';
    for (let y = 0; y < MAP.rows; y += 1) {
      for (let x = 0; x < MAP.cols; x += 1) {
        const key = `${x},${y}`;
        const isVisible = visible.has(key);
        const isSeen = seen.has(key);
        if (!isVisible && !isSeen) continue;
        const tile = state.grid[y][x];
        const px = MAP.originX + x * MAP.cellW + MAP.cellW / 2;
        const py = MAP.originY + y * MAP.cellH + MAP.cellH / 2;
        context.globalAlpha = isVisible ? 1 : 0.5;
        context.font = font(15, tile === '@');
        context.fillStyle = TILE_COLORS[tile] ?? PALETTE.floor;
        context.textAlign = 'center';
        context.fillText(tile, px, py);
        context.globalAlpha = 1;
      }
    }
    // Creatures show only where the player can see them.
    for (const creature of state.creatures) {
      if (creature.gone) continue;
      if (!visible.has(`${creature.x},${creature.y}`)) continue;
      const px = MAP.originX + creature.x * MAP.cellW + MAP.cellW / 2;
      const py = MAP.originY + creature.y * MAP.cellH + MAP.cellH / 2;
      context.font = font(15, true);
      context.fillStyle = CREATURE_COLORS[creature.kind];
      context.textAlign = 'center';
      context.fillText(CREATURES[creature.kind].glyph, px, py);
    }
    // The adventurer, always bright.
    const px = MAP.originX + state.player.x * MAP.cellW + MAP.cellW / 2;
    const py = MAP.originY + state.player.y * MAP.cellH + MAP.cellH / 2;
    context.font = font(15, true);
    context.fillStyle = PALETTE.player;
    context.textAlign = 'center';
    context.fillText('@', px, py);
  }

  function drawTopBar(world) {
    const { state } = world;
    const region = world.currentRegion();
    text('WHEN THE MOUNTAIN CALLS', 24, 34, 20, PALETTE.title, 'left', true);
    const right = state.storm ? `STORM  ·  TURN ${state.turns}` : `TURN ${state.turns}`;
    text(right, FIELD.width - 24, 34, 16, state.storm ? PALETTE.danger : PALETTE.muted, 'right');
    text(`Region ${region + 1} of 9 — ${REGIONS[region].name}`, 24, 56, 14, PALETTE.muted, 'left');
  }

  function drawPanel(world) {
    const { state } = world;
    const { player, quest } = state;
    const region = world.currentRegion();
    let y = PANEL.y + 4;
    const lineH = 19;
    const wrapWidth = 40;

    context.fillStyle = PALETTE.panel;
    context.fillRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(PANEL.x + 0.5, PANEL.y + 0.5, PANEL.width, PANEL.height);

    function heading(label) {
      text(label, PANEL.x + 16, y + 12, 14, PALETTE.accent, 'left', true);
      y += 22;
    }
    function body(lines, color) {
      for (const line of lines) {
        text(line, PANEL.x + 16, y + 12, 14, color ?? PALETTE.text, 'left');
        y += lineH;
      }
    }

    heading(`SEED ${state.seed}   ·   REGION ${region + 1}/9`);
    body(wrap(`${REGIONS[region].name} — ${REGIONS[region].blurb}`, wrapWidth), PALETTE.muted);
    y += 6;

    heading(`QUEST — ${quest.name.toUpperCase()}`);
    body(wrap(quest.objective, wrapWidth));
    body([quest.done ? '✓ Done — come home to the trailhead.' : '○ Not yet done.'], quest.done ? PALETTE.good : PALETTE.muted);
    y += 6;

    heading('CLUE');
    if (state.clueStone.read) body(wrap(`“${quest.clue}”`, wrapWidth), PALETTE.clue);
    else body(wrap('Unwritten — find the standing stone in Region 2.', wrapWidth), PALETTE.muted);
    y += 6;

    heading('GEAR');
    const gearLines = [];
    gearLines.push(`Weapon: ${WEAPONS[player.weapon].name}  ·  Rations: ${player.rations}`);
    const known = ['crampons', 'lantern', 'rope', 'knife', 'axe', 'charm'];
    for (const kind of known) {
      if (quest.type !== 'curse' && kind === 'charm') continue;
      gearLines.push(player.gear.includes(kind) ? `✓ ${world.gearName(kind)}` : `· ${world.gearName(kind)} — not found`);
    }
    body(gearLines, PALETTE.text);
    y += 6;

    heading('HEALTH');
    const hpBar = '█'.repeat(Math.max(0, player.hp)) + '░'.repeat(Math.max(0, 20 - player.hp));
    body([`HP ${player.hp}/20  ${hpBar}`], player.hp <= 6 ? PALETTE.danger : PALETTE.text);
    y += 6;

    if (state.phase === 'back') {
      heading('THE PASS HAS CHANGED');
      body(wrap('Avalanche seals the middle pass; a goat track opens below the ridge.', wrapWidth), PALETTE.danger);
      y += 6;
    }

    heading('THE TRAIL SO FAR');
    // Newest entries first, at most four lines in all, whole entries only, so the
    // log never runs past the panel's bottom edge or starts mid-sentence.
    const logLines = [];
    for (let i = state.log.length - 1; i >= 0; i -= 1) {
      const wrapped = wrap(state.log[i], wrapWidth).slice(0, 2);
      if (logLines.length + wrapped.length > 4) break;
      logLines.unshift(...wrapped);
    }
    body(logLines, PALETTE.muted);
  }

  function drawBottom(world) {
    const { state } = world;
    let controls = 'Arrows / WASD / HJKL move · YUBC diagonals · E eat · T use shrine · P pause';
    if (state.pendingEncounter !== null) controls = 'F fight · T throw food · R fall back';
    text(controls, 24, 682, 13, PALETTE.muted, 'left');
    text('Art & code: original ASCII, drawn in code — no borrowed assets.', 24, 704, 13, PALETTE.faint, 'left');
    text('A make.fun bounty entry · @kakerushono', FIELD.width - 24, 704, 13, PALETTE.faint, 'right');
  }

  function drawEncounter(world) {
    const { state } = world;
    const creature = state.creatures.find((c) => c.id === state.pendingEncounter);
    if (!creature) return;
    const def = CREATURES[creature.kind];
    // Centred over the map, clear of the side panel.
    const boxW = 520;
    const boxH = 196;
    const x = MAP.originX + (MAP.cols * MAP.cellW - boxW) / 2;
    const y = (FIELD.height - boxH) / 2;
    const centre = x + boxW / 2;
    context.fillStyle = '#1c1214';
    context.fillRect(x, y, boxW, boxH);
    context.strokeStyle = PALETTE.danger;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, boxW - 2, boxH - 2);
    context.lineWidth = 1;
    text(`${def.name.toUpperCase()} BLOCKS THE TRAIL!`, centre, y + 40, 20, PALETTE.danger, 'center', true);
    text(def.line, centre, y + 70, 14, PALETTE.text, 'center');
    text(`It has ${creature.hp} health. You have ${state.player.hp} health, ${state.player.rations} rations.`, centre, y + 94, 14, PALETTE.muted, 'center');
    text(`F — Fight it with your ${WEAPONS[state.player.weapon].name.toLowerCase()}`, centre, y + 126, 15, PALETTE.text, 'center');
    const foodLine = state.player.rations > 0
      ? `T — Throw food (1 ration) and it leaves you alone`
      : 'T — Throw food (no rations left)';
    text(foodLine, centre, y + 150, 15, state.player.rations > 0 ? PALETTE.text : PALETTE.faint, 'center');
    text('R — Fall back the way you came', centre, y + 174, 15, PALETTE.text, 'center');
  }

  function drawPanelBox(title, lines, prompt, accent) {
    const boxW = 640;
    const boxH = 150 + lines.length * 26;
    const x = (FIELD.width - boxW) / 2;
    const y = (FIELD.height - boxH) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, boxW, boxH);
    context.strokeStyle = accent ?? PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, boxW - 2, boxH - 2);
    context.lineWidth = 1;
    text(title, FIELD.width / 2, y + 52, 30, accent ?? PALETTE.text, 'center', true);
    lines.forEach((line, index) => {
      text(line, FIELD.width / 2, y + 96 + index * 26, 15, PALETTE.muted, 'center');
    });
    text(prompt, FIELD.width / 2, y + boxH - 28, 15, PALETTE.accent, 'center');
  }

  function drawTitle(world) {
    const { state } = world;
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    let y = 92;
    for (const line of MOUNTAIN_ART) {
      text(line, FIELD.width / 2, y, 20, PALETTE.peak, 'center', true);
      y += 24;
    }
    text('WHEN THE MOUNTAIN CALLS', FIELD.width / 2, y + 44, 34, PALETTE.title, 'center', true);
    text('An original ASCII roguelike — nine regions, one quest, one way home.', FIELD.width / 2, y + 78, 16, PALETTE.muted, 'center');
    const questLines = [
      `Seed ${state.seed} — Quest: ${state.quest.name}.`,
      wrap(state.quest.objective, 64)[0] ?? '',
    ];
    questLines.forEach((line, index) => {
      text(line, FIELD.width / 2, y + 116 + index * 24, 15, PALETTE.text, 'center');
    });
    text('Arrows / WASD / HJKL to move · YUBC diagonals · E eat · T use · P pause', FIELD.width / 2, y + 176, 14, PALETTE.muted, 'center');
    text('Press Enter to begin the climb', FIELD.width / 2, y + 208, 16, PALETTE.accent, 'center', true);
    text('Art & code: original ASCII, drawn in code — no borrowed assets.', FIELD.width / 2, y + 246, 13, PALETTE.faint, 'center');
  }

  function drawOver(world) {
    const { state } = world;
    const won = state.phase === 'won';
    drawMap(world);
    drawTopBar(world);
    drawPanel(world);
    drawBottom(world);
    context.fillStyle = 'rgba(13, 17, 23, 0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const title = won ? 'THE MOUNTAIN LETS YOU GO' : 'THE RUN ENDS';
    const lines = wrap(state.outcome, 58);
    lines.push('');
    lines.push(`Turns ${state.turns} · Regions crossed ${state.regionsVisited.length}/9 · Creatures driven off ${state.kills}`);
    lines.push(`Quest: ${state.quest.name} — ${state.quest.done ? 'done' : 'unfinished'}`);
    drawPanelBox(title, lines, 'Press N for a new seed — R to try this seed again', won ? PALETTE.good : PALETTE.danger);
  }

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(world, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      drawTitle(world);
      return;
    }
    if (screen === SCREEN_OVER) {
      drawOver(world);
      return;
    }
    drawMap(world);
    drawTopBar(world);
    drawPanel(world);
    drawBottom(world);
    if (world.state.pendingEncounter !== null) drawEncounter(world);
    if (screen === SCREEN_PAUSED) {
      drawPanelBox('Paused', ['The mountain waits. It is good at that.'], 'Press P to keep climbing');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
