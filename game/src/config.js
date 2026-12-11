// Every tuning number, name and colour in one place. The playfield is a fixed 1280x720
// logical area; the renderer scales it to the window, so no rule below depends on the
// screen size. The map itself is a 64x30 grid of ASCII cells.

export const FIELD = { width: 1280, height: 720 };

export const MAP = { cols: 64, rows: 30, originX: 24, originY: 64, cellW: 13, cellH: 19 };
export const PANEL = { x: 880, y: 44, width: 376, height: 620 };

/** The simulation's fixed step, in seconds (the title screen's backdrop drift). */
export const STEP = 1 / 60;

/** Player numbers. */
export const PLAYER = {
  maxHp: 20,
  startRations: 8,
  eatHeal: 5,
  /** Turns between ration ticks; at zero rations, turns between hunger damage ticks. */
  hungerEvery: 40,
  starveEvery: 10,
};

/** Damage by weapon: stick, knife, axe. */
export const WEAPONS = {
  stick: { name: 'Walking Stick', damage: 2 },
  knife: { name: 'Hunting Knife', damage: 3 },
  axe: { name: 'Iron Axe', damage: 5 },
};

/** Creature kinds: glyph, hit points, damage, whether it attacks, and its line. */
export const CREATURES = {
  goat: { glyph: 'g', name: 'mountain goat', hp: 3, damage: 0, hostile: false, line: 'A goat watches you, chewing, unimpressed.' },
  wolf: { glyph: 'w', name: 'grey wolf', hp: 5, damage: 2, hostile: true, line: 'A grey wolf bares its teeth on the trail.' },
  bandit: { glyph: 'b', name: 'crag bandit', hp: 7, damage: 2, hostile: true, line: 'A crag bandit steps out, cudgel raised, grinning.' },
  wraith: { glyph: 's', name: 'snow wraith', hp: 4, damage: 2, hostile: true, line: 'A snow wraith coils out of the storm.' },
  beast: { glyph: 'B', name: 'Beast of the Peak', hp: 16, damage: 3, hostile: true, line: 'The Beast of the Peak rears up, antlers scraping stone.' },
};

/** The nine regions, in the order the pass crosses them (a snake through the 3x3 grid). */
export const REGIONS = [
  { name: 'Pinewood Gate', theme: 'pine', blurb: 'Pines crowd the trailhead.' },
  { name: "Shepherds' Rest", theme: 'meadow', blurb: 'A standing stone keeps watch here.' },
  { name: 'Scree Slope', theme: 'scree', blurb: 'Loose stone underfoot.' },
  { name: 'Frozen Tarn', theme: 'ice', blurb: 'Black water under thin ice.' },
  { name: 'The Dark Hollow', theme: 'dark', blurb: 'The light thins out here.' },
  { name: 'Windcut Ridge', theme: 'ridge', blurb: 'The wind cuts straight through you.' },
  { name: 'Old Shrine Field', theme: 'shrine', blurb: 'Old stones, older silence.' },
  { name: 'The High Cwm', theme: 'cwm', blurb: 'The mountain leans in close.' },
  { name: 'The Calling Peak', theme: 'peak', blurb: 'The summit. The call ends here.' },
];

/** The three gates on the pass, in snake order: the corridor they seal and the gear that opens them. */
export const GATES = [
  { from: 2, to: 3, kind: 'ice', gear: 'crampons', label: 'the ice-slick pass' },
  { from: 4, to: 5, kind: 'dark', gear: 'lantern', label: 'the lightless hollow' },
  { from: 7, to: 8, kind: 'chasm', gear: 'rope', label: 'the rope-cut chasm' },
];

/** Gear found in the pass: where it waits (region index) and what it does. */
export const GEAR = {
  crampons: { name: 'Crampons', region: 2, line: 'Crampons — bite into ice. The frozen pass will hold you now.' },
  lantern: { name: 'Storm Lantern', region: 3, line: 'Storm Lantern — its flame does not go out. The dark hollow will show itself.' },
  rope: { name: 'Climbing Rope', region: 6, line: 'Climbing Rope — knotted and true. The chasm can be crossed.' },
  knife: { name: 'Hunting Knife', region: 1, line: 'Hunting Knife — a keener edge than your stick.' },
  axe: { name: 'Iron Axe', region: 6, line: 'Iron Axe — heavy, honest. The only thing that bites the Beast.' },
  charm: { name: 'Sunward Charm', region: 6, line: 'Sunward Charm — warm as noon. The shrine will listen to it.' },
};

/** Sight radius in tiles: open ground, the storm on the way back. */
export const SIGHT = { normal: 9, storm: 5 };

export const PALETTE = {
  backdrop: '#0d1117',
  panel: '#151b23',
  panelEdge: '#30363d',
  text: '#e6edf3',
  muted: '#8b949e',
  faint: '#6e7681',
  accent: '#f2c94c',
  danger: '#ff7b72',
  good: '#7ee0c3',
  title: '#ffd866',
  floor: '#9aa5b1',
  trail: '#7d8590',
  wall: '#484f58',
  pine: '#3fb27f',
  peak: '#c9d1d9',
  water: '#58a6ff',
  snow: '#dbe7f3',
  player: '#ffd866',
  wolf: '#ff7b72',
  bandit: '#d29922',
  wraith: '#bc8cff',
  beast: '#ff9e64',
  goat: '#a3b18a',
  gear: '#f2c94c',
  relic: '#ffd700',
  shrine: '#7ee0c3',
  clue: '#79c0ff',
  food: '#f0883e',
  gate: '#e3b341',
  rubble: '#6e7681',
};

export const FONT = '"Courier New", Courier, monospace';

/** Where the best run is kept between visits (this browser only). */
export const BEST_KEY = 'mountain-calls.best';
