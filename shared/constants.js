// Constants shared by the server and the client. Keep this file dependency-free.

export const DISH_CATEGORIES = ['APPETIZER', 'MAIN', 'SIDE', 'DESSERT', 'DRINK'];
export const AISLES = ['PRODUCE', 'MEAT', 'DAIRY', 'PANTRY', 'DRINKS', 'OTHER'];
export const DISH_STATUS = {
  NEEDS_COOK: 'NEEDS_COOK',
  INGREDIENTS_NEEDED: 'INGREDIENTS_NEEDED',
  READY: 'READY',
};

// Avatar = one character from the pixel-art roster (art/pixellab/catalog.py). Older saves used base/sweater/hat/prop;
// the client maps those to the closest character.
export const CHARACTERS = {
  'sweater-red': 'Reindeer sweater', santa: 'Santa', 'mrs-claus': 'Mrs. Claus', elf: 'Elf', snowman: 'Snowman',
  reindeer: 'Reindeer', gingerbread: 'Gingerbread', penguin: 'Penguin', nutcracker: 'Nutcracker', grandma: 'Grandma',
  grandpa: 'Grandpa', 'onesie-kid': 'Onesie kid', 'sweater-green': 'Tree sweater', 'sweater-blue': 'Snowflake sweater',
  flannel: 'Cocoa lumberjack', 'candy-hoodie': 'Candy hoodie',
};
export const AVATAR_OPTIONS = { char: Object.keys(CHARACTERS) };
export const DEFAULT_AVATAR = { char: 'sweater-red' };
const OLD_BASE = { snowman: 'snowman', reindeer: 'reindeer', penguin: 'penguin' };
const OLD_SWEATER = { 'red-reindeer': 'sweater-red', 'green-tree': 'sweater-green', 'blue-snowflake': 'sweater-blue',
  'purple-tinsel': 'grandma', 'gold-gaudy': 'nutcracker', 'candy-stripe': 'candy-hoodie' };
/** Which roster character an avatar config shows (older saves used base/sweater). */
export function charOf(avatar) {
  if (!avatar) return 'sweater-red';
  if (avatar.char) return avatar.char;
  return OLD_BASE[avatar.base] ?? OLD_SWEATER[avatar.sweater] ?? 'sweater-red';
}
export const DIRECTIONS = ['down', 'down-right', 'right', 'up-right', 'up', 'up-left', 'left', 'down-left'];

export const ORNAMENT_TYPES = {
  // classic
  'bauble-red': { label: 'Red bauble', kind: 'classic' },
  'bauble-gold': { label: 'Gold bauble', kind: 'classic' },
  'bauble-blue': { label: 'Blue bauble', kind: 'classic' },
  'candy-cane': { label: 'Candy cane', kind: 'classic' },
  lights: { label: 'String light', kind: 'classic' },
  bell: { label: 'Bell', kind: 'classic' },
  star: { label: 'Star', kind: 'classic' },
  // chaotic
  pizza: { label: 'Pizza slice', kind: 'chaotic' },
  'disco-ball': { label: 'Disco ball', kind: 'chaotic' },
  'rubber-chicken': { label: 'Rubber chicken', kind: 'chaotic' },
  pickle: { label: 'Christmas pickle', kind: 'chaotic' },
  'mini-avatar': { label: 'Mini me', kind: 'chaotic' },
};
export const TOPPER_TYPES = ['star', 'angel', 'rubber-chicken', 'pizza', 'disco-ball', 'mini-avatar'];
export const MAX_ORNAMENTS_PER_USER = 12;

export const STOCKING_PATTERNS = ['plain', 'stripes', 'dots', 'snowflakes', 'zigzag'];
export const STOCKING_ITEM_TYPES = ['NOTE', 'TRINKET', 'COAL'];
export const TRINKETS = ['🍬', '🧸', '🎮', '⭐', '🍪', '🦆', '💎', '🎲'];
export const MIN_STOCKING_SLOTS = 10;

export const DRAW_PALETTE = ['#c0392b', '#e74c3c', '#27ae60', '#145a32', '#f1c40f', '#ffffff', '#2980b9', '#8e44ad', '#6e2c00', '#111111'];
export const GRINCH_PALETTE = ['#39ff14', '#2ecc40', '#1e8449', '#0b5345', '#145a32', '#000000', '#1c1c1c'];
export const DRAW_STAMPS = ['⭐', '🎄', '❄️', '🎁', '🔔', '☃️', '🦌', '🍪'];
export const WALL_CANVAS = { width: 900, height: 390 };

export const WISHLIST_MIN = 3;
export const WISHLIST_MAX = 5;

export const GRINCH_COOLDOWN_MS = 15_000;
export const GRINCH_TRAIL_MS = 15_000;
export const BUBBLE_MS = 6_000;
export const POSITION_HZ = 15;
export const CHAT_HISTORY = 100;
export const CHAT_MAX_LEN = 240;

export const MINIGAME_ID = 'lemmings';
export const MINIGAMES = ['lemmings'];
export const LEMMINGS_SKILLS = ['climber', 'floater', 'bomber', 'blocker', 'builder', 'basher', 'miner', 'digger'];

/** Panic stage from milliseconds remaining until the event. */
export function panicStage(msLeft) {
  const day = 86_400_000;
  if (msLeft <= 0) return 'arrived';
  if (msLeft < 2 * day) return 'panic';
  if (msLeft < 7 * day) return 'hectic';
  if (msLeft < 14 * day) return 'festive';
  return 'cozy';
}

/** 0..1 panic level used for the gauge needle (0 = 30+ days, 1 = event time). */
export function panicLevel(msLeft) {
  const day = 86_400_000;
  return Math.max(0, Math.min(1, 1 - msLeft / (30 * day)));
}
