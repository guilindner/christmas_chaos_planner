// The house floor plan, in world units (1 unit = 1 CSS pixel at zoom 1).
// The view is 3/4 top-down: the north wall shows a tall "wall face" (y 0..WALL_FACE)
// where windows, the drawing frame, the mantle and the panic meter hang.

export const WORLD = { width: 1800, height: 1100 };
export const WALL_FACE = 160;
export const T = 20; // wall thickness

export const ROOMS = [
  { id: 'living', name: 'Living Room', x: T, y: WALL_FACE, w: 1100 - T, h: 1100 - WALL_FACE - T, floor: '#8b5a3c' },
  { id: 'kitchen', name: 'Kitchen', x: 1120, y: WALL_FACE, w: 1800 - 1120 - T, h: 620 - WALL_FACE, floor: '#d9d2c3' },
  { id: 'hall', name: 'Hallway', x: 1120, y: 640, w: 1800 - 1120 - T, h: 1100 - 640 - T, floor: '#6d4c41' },
];

// Solid wall rectangles (things you cannot walk through).
export const WALLS = [
  // outer
  { x: 0, y: 0, w: 1800, h: WALL_FACE },            // north wall face
  { x: 0, y: 0, w: T, h: 1100 },                     // west
  { x: 1800 - T, y: 0, w: T, h: 1100 },              // east
  { x: 0, y: 1100 - T, w: 1800, h: T },              // south
  // living | kitchen+hall divider (door gaps at y 400..520 and 820..940)
  { x: 1100, y: WALL_FACE, w: 20, h: 400 - WALL_FACE },
  { x: 1100, y: 520, w: 20, h: 820 - 520 },
  { x: 1100, y: 940, w: 20, h: 1100 - 940 },
  // kitchen | hall divider (door gap x 1300..1420)
  { x: 1120, y: 620, w: 1300 - 1120, h: 20 },
  { x: 1420, y: 620, w: 1800 - 1420, h: 20 },
  // utility closet in the hall's south-east corner (door gap y 900..980 on its west wall)
  { x: 1600, y: 820, w: 1800 - 1600, h: 20 },
  { x: 1600, y: 820, w: 20, h: 900 - 820 },
  { x: 1600, y: 980, w: 20, h: 1100 - 980 },
];

// Furniture: drawn by the renderer, solid for movement.
export const FURNITURE = [
  { id: 'tree', x: 175, y: 470, w: 130, h: 50, solid: true },          // tree trunk / pot footprint
  { id: 'fireplace', x: 600, y: WALL_FACE, w: 200, h: 40, solid: true },
  { id: 'sofa', x: 480, y: 610, w: 260, h: 70, solid: true },
  { id: 'coffee-table', x: 545, y: 740, w: 130, h: 50, solid: true },
  { id: 'armchair', x: 860, y: 560, w: 90, h: 90, solid: true },
  { id: 'bookshelf', x: 36, y: 1010, w: 84, h: 50, solid: true },
  { id: 'piano', x: 880, y: 1000, w: 170, h: 60, solid: true },
  { id: 'lamp', x: 790, y: 640, w: 26, h: 26, solid: true },
  { id: 'console', x: 1450, y: 655, w: 130, h: 40, solid: true },
  { id: 'island', x: 1360, y: 330, w: 220, h: 90, solid: true },
  { id: 'counter', x: 1140, y: WALL_FACE, w: 420, h: 50, solid: true },
  { id: 'fridge', x: 1680, y: WALL_FACE, w: 90, h: 70, solid: true },
  { id: 'table', x: 1200, y: 470, w: 160, h: 90, solid: true },
  { id: 'coat-rack', x: 1150, y: 980, w: 50, h: 50, solid: true },
  { id: 'shoe-rack', x: 1260, y: 1040, w: 120, h: 40, solid: true },
  { id: 'boxes', x: 1690, y: 860, w: 80, h: 60, solid: true },
  { id: 'arcade', x: 36, y: 720, w: 70, h: 60, solid: true },
];

// Wall-face decor (not collidable — lives on the north wall face).
export const WALL_DECOR = {
  windows: [
    { x: 50, y: 28, w: 150, h: 104 },
    { x: 950, y: 28, w: 130, h: 104 },
    { x: 1572, y: 28, w: 84, h: 86 },
  ],
  drawingFrame: { x: 230, y: 16, w: 300, h: 130 },
  panicMeter: { x: 840, y: 30, w: 90, h: 100 },
  mantle: { x: 596, y: 30, w: 208, h: 14 },
};

// Interaction hotspots: `at` is the floor point the avatar walks to; `click` is the clickable area.
export const HOTSPOTS = [
  { id: 'kitchen', name: 'Kitchen Island', icon: '🍗', at: { x: 1470, y: 450 }, click: { x: 1340, y: 300, w: 260, h: 130 }, radius: 120,
    hint: 'Dishes & the master grocery list' },
  { id: 'tree', name: 'Christmas Tree', icon: '🎄', at: { x: 240, y: 560 }, click: { x: 140, y: 200, w: 200, h: 330 }, radius: 130,
    hint: 'Secret Santa, wishlists & tree decorating' },
  { id: 'wall', name: 'Drawing Wall', icon: '🎨', at: { x: 380, y: 210 }, click: { x: 230, y: 16, w: 300, h: 130 }, radius: 120,
    hint: 'Collaborative wall canvas' },
  { id: 'fireplace', name: 'Fireplace Mantle', icon: '🧦', at: { x: 700, y: 250 }, click: { x: 570, y: 60, w: 260, h: 140 }, radius: 120,
    hint: 'Hang & stuff stockings' },
  { id: 'fusebox', name: 'Fuse Box', icon: '⚡', at: { x: 1700, y: 1000 }, click: { x: 1740, y: 930, w: 40, h: 60 }, radius: 90,
    hint: 'Do not touch. Seriously.' },
  { id: 'arcade', name: 'Elf Lemmings', icon: '🕹️', at: { x: 145, y: 760 }, click: { x: 26, y: 650, w: 92, h: 136 }, radius: 120,
    hint: 'Rescue marching elves in a Lemmings mini-game' },
];

export const SPAWN = { x: 1450, y: 900 };
export const AVATAR_RADIUS = 14;

export function rectsOverlapCircle(r, cx, cy, rad) {
  const nx = Math.max(r.x, Math.min(cx, r.x + r.w));
  const ny = Math.max(r.y, Math.min(cy, r.y + r.h));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < rad * rad;
}

export const SOLIDS = [...WALLS, ...FURNITURE.filter(f => f.solid)];

export function isWalkable(x, y, rad = AVATAR_RADIUS) {
  if (x < rad || y < rad || x > WORLD.width - rad || y > WORLD.height - rad) return false;
  for (const r of SOLIDS) if (rectsOverlapCircle(r, x, y, rad)) return false;
  return true;
}

export function hotspotById(id) {
  return HOTSPOTS.find(h => h.id === id);
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
