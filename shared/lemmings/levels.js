// Pure-data level definitions and terrain rasterization shared between client and tests.
// Keep dependency-free (no DOM or Node APIs).

export const FIELD = { width: 640, height: 360 };

export const CELL = {
  EMPTY: 0,
  TERRAIN: 1,
  STEEL: 2,
  BRIDGE: 3,
  HAZARD: 4,
};

export const LEMMINGS_LEVELS = [
  {
    id: 'chimney-drop',
    index: 1,
    name: 'Chimney Drop',
    subtitle: 'Attic workshop above the living room',
    tip: 'Use a Digger (8) to carve straight down through the attic floorboards.',
    theme: 'attic',
    total: 10,
    required: 7,
    timeSec: 120,
    minReleaseRate: 45,
    spawnDir: 1,
    spawn: { x: 110, y: 100 },
    exit: { x: 525, y: 195 },
    skills: { climber: 0, floater: 0, bomber: 2, blocker: 2, builder: 2, basher: 2, miner: 2, digger: 4 },
    shapes: [
      { type: 'rect', x: 20, y: 40, w: 15, h: 320, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 605, y: 40, w: 15, h: 320, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 35, y: 50, w: 15, h: 115, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 350, y: 50, w: 15, h: 115, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 50, y: 135, w: 300, h: 25, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 35, y: 195, w: 570, h: 165, cell: CELL.TERRAIN, material: 'snow' },
    ],
  },
  {
    id: 'gingerbread-wall',
    index: 2,
    name: 'Gingerbread Wall',
    subtitle: 'A towering frosted cookie blocks the sleigh',
    tip: 'Bash (6) straight through the gingerbread wall—and block (4) the cocoa edge if needed.',
    theme: 'workshop',
    total: 12,
    required: 9,
    timeSec: 150,
    minReleaseRate: 45,
    spawnDir: 1,
    spawn: { x: 165, y: 195 },
    exit: { x: 530, y: 240 },
    skills: { climber: 1, floater: 0, bomber: 2, blocker: 3, builder: 2, basher: 4, miner: 1, digger: 2 },
    shapes: [
      { type: 'rect', x: 0, y: 315, w: 95, h: 45, cell: CELL.HAZARD, material: 'cocoa' },
      { type: 'rect', x: 95, y: 240, w: 510, h: 120, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 330, y: 120, w: 60, h: 120, cell: CELL.TERRAIN, material: 'gingerbread' },
      { type: 'rect', x: 605, y: 80, w: 15, h: 280, cell: CELL.TERRAIN, material: 'snow' },
    ],
  },
  {
    id: 'cocoa-crossing',
    index: 3,
    name: 'Hot Cocoa Crossing',
    subtitle: 'A steaming mug gap stands between the elves and home',
    tip: 'Hold the crowd with a Blocker (4), chain Builders (5) across the cocoa, then Bomber (3) the blocker free.',
    theme: 'cocoa',
    total: 12,
    required: 9,
    timeSec: 180,
    minReleaseRate: 40,
    spawnDir: 1,
    spawn: { x: 100, y: 185 },
    exit: { x: 525, y: 215 },
    skills: { climber: 0, floater: 0, bomber: 2, blocker: 3, builder: 6, basher: 1, miner: 0, digger: 1 },
    shapes: [
      { type: 'rect', x: 20, y: 80, w: 20, h: 280, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 40, y: 230, w: 215, h: 130, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 255, y: 315, w: 90, h: 45, cell: CELL.HAZARD, material: 'cocoa' },
      { type: 'rect', x: 345, y: 215, w: 260, h: 145, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 605, y: 80, w: 15, h: 280, cell: CELL.TERRAIN, material: 'wood' },
    ],
  },
  {
    id: 'candy-cavern',
    index: 4,
    name: 'Candy Cane Cavern',
    subtitle: 'Steel beams lurk beneath the peppermint snowbank',
    tip: 'Vertical digging hits steel—use a Miner (7) to tunnel diagonally, then Bash (6) the final snow pillar.',
    theme: 'cavern',
    total: 15,
    required: 11,
    timeSec: 180,
    minReleaseRate: 45,
    spawnDir: 1,
    spawn: { x: 90, y: 80 },
    exit: { x: 565, y: 270 },
    skills: { climber: 1, floater: 4, bomber: 2, blocker: 2, builder: 2, basher: 4, miner: 4, digger: 2 },
    shapes: [
      { type: 'rect', x: 20, y: 40, w: 18, h: 320, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 605, y: 40, w: 15, h: 320, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 38, y: 115, w: 252, h: 35, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 230, y: 150, w: 225, h: 120, cell: CELL.TERRAIN, material: 'peppermint' },
      { type: 'rect', x: 435, y: 115, w: 20, h: 35, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 230, y: 175, w: 55, h: 20, cell: CELL.STEEL, material: 'steel' },
      { type: 'rect', x: 38, y: 270, w: 567, h: 90, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 495, y: 205, w: 30, h: 65, cell: CELL.TERRAIN, material: 'snow' },
    ],
  },
  {
    id: 'chimney-tower',
    index: 5,
    name: "Santa's Chimney Tower",
    subtitle: 'Reinforced steel base below, soft gingerbread above',
    tip: 'Build (5) up above the steel base, Bash (6) through the gingerbread, then bridge the cocoa moat.',
    theme: 'tower',
    total: 15,
    required: 12,
    timeSec: 210,
    minReleaseRate: 45,
    spawnDir: 1,
    spawn: { x: 90, y: 205 },
    exit: { x: 560, y: 250 },
    skills: { climber: 2, floater: 2, bomber: 2, blocker: 2, builder: 6, basher: 4, miner: 2, digger: 2 },
    shapes: [
      { type: 'rect', x: 20, y: 40, w: 20, h: 320, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 605, y: 40, w: 15, h: 320, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 40, y: 250, w: 230, h: 110, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 270, y: 215, w: 40, h: 35, cell: CELL.STEEL, material: 'steel' },
      { type: 'rect', x: 270, y: 145, w: 40, h: 70, cell: CELL.TERRAIN, material: 'gingerbread' },
      { type: 'rect', x: 310, y: 250, w: 110, h: 110, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 420, y: 315, w: 75, h: 45, cell: CELL.HAZARD, material: 'cocoa' },
      { type: 'rect', x: 495, y: 250, w: 110, h: 110, cell: CELL.TERRAIN, material: 'snow' },
    ],
  },
  {
    id: 'grinch-gauntlet',
    index: 6,
    name: "The Grinch's Gauntlet",
    subtitle: 'Three tiers of holiday traps above the cocoa sea',
    tip: 'Bash the snow wall, hold the edge with a Blocker, bridge to the terrace, Dig down, and bomb the blocker free.',
    theme: 'gauntlet',
    total: 20,
    required: 15,
    timeSec: 240,
    minReleaseRate: 45,
    spawnDir: 1,
    spawn: { x: 90, y: 75 },
    exit: { x: 410, y: 225 },
    skills: { climber: 2, floater: 2, bomber: 2, blocker: 3, builder: 6, basher: 4, miner: 2, digger: 4 },
    shapes: [
      { type: 'rect', x: 20, y: 40, w: 15, h: 320, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 605, y: 40, w: 15, h: 320, cell: CELL.TERRAIN, material: 'wood' },
      { type: 'rect', x: 35, y: 110, w: 205, h: 25, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 170, y: 130, w: 18, h: 35, cell: CELL.TERRAIN, material: 'gingerbread' },
      { type: 'rect', x: 170, y: 165, w: 240, h: 28, cell: CELL.TERRAIN, material: 'gingerbread' },
      { type: 'rect', x: 320, y: 105, w: 35, h: 60, cell: CELL.TERRAIN, material: 'snow' },
      { type: 'rect', x: 35, y: 315, w: 325, h: 45, cell: CELL.HAZARD, material: 'cocoa' },
      { type: 'rect', x: 470, y: 165, w: 135, h: 20, cell: CELL.TERRAIN, material: 'peppermint' },
      { type: 'rect', x: 360, y: 225, w: 245, h: 135, cell: CELL.TERRAIN, material: 'snow' },
    ],
  },
];

export const LEMMINGS_LEVEL_IDS = LEMMINGS_LEVELS.map(l => l.id);

export function levelById(id) {
  return LEMMINGS_LEVELS.find(l => l.id === id) ?? null;
}

/** Populate a Uint8Array(FIELD.width * FIELD.height) mask from a level's shapes. */
export function buildTerrainMask(level) {
  const { width, height } = FIELD;
  const mask = new Uint8Array(width * height);
  for (const s of level.shapes) {
    if (s.type !== 'rect') continue;
    const x0 = Math.max(0, Math.floor(s.x));
    const y0 = Math.max(0, Math.floor(s.y));
    const x1 = Math.min(width, Math.ceil(s.x + s.w));
    const y1 = Math.min(height, Math.ceil(s.y + s.h));
    for (let y = y0; y < y1; y++) {
      const row = y * width;
      for (let x = x0; x < x1; x++) mask[row + x] = s.cell;
    }
  }
  return mask;
}
