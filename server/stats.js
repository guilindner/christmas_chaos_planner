// Aggregate numbers for the Christmas dashboard. Everything here is either already public in the house
// or an aggregate that cannot reveal a secret:
//  - Secret Santa: only counts (drawn / bought), never who gives to whom.
//  - Wishlist claims: counted over everyone else's items, so you never learn anything about your own list.
//  - Stockings: counts per stocking are already on the badges; what's inside (trinket mix) only after the big day.
//  - Grinch flips: counted, never attributed (the house only ever says "someone").
import { getSettings, now } from './schema.js';
import { ROOMS } from '../shared/world.js';
import {
  DISH_CATEGORIES, AISLES, ORNAMENT_TYPES, MAX_ORNAMENTS_PER_USER, WISHLIST_MIN, CHARACTERS, charOf, DRAW_STAMPS,
} from '../shared/constants.js';
import { LEMMINGS_LEVELS } from '../shared/lemmings/levels.js';

const DAY = 86_400_000;
const parseJson = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };
const countBy = (rows, key) => { const m = {}; for (const r of rows) { const k = key(r); if (k != null) m[k] = (m[k] ?? 0) + 1; } return m; };
const sumBy = (rows, f) => rows.reduce((a, r) => a + f(r), 0);
const top = (obj, n = 8) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ key: k, n: v }));

function pathLength(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return d;
}

function roomAt(p) {
  if (!p) return null;
  if (p.x >= 1600 && p.y >= 820) return 'closet';
  const r = ROOMS.find(r => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
  return r?.id ?? 'living';
}

/**
 * @param house  the House (db, positions, presence)
 * @param me     viewer's user id
 * @param tzOffset viewer's Date#getTimezoneOffset() in minutes, so days and hours are in their local time
 */
export function computeStats(house, me, { tzOffset = 0 } = {}) {
  const db = house.db;
  const t = now();
  const settings = getSettings(db);
  const users = db.prepare('SELECT * FROM users ORDER BY created_at').all();
  const nameOf = Object.fromEntries(users.map(u => [u.id, u.display_name]));
  const named = list => list.map(({ key, n }) => ({ key, name: nameOf[key] ?? 'Someone who left', n }));
  const local = ms => new Date(ms - tzOffset * 60_000); // read with getUTC* to get the viewer's local fields

  // ---------------------------------------------------------------- people
  const online = users.filter(u => house.isOnline(u.id));
  const asleep = users.filter(u => !house.isOnline(u.id) && u.avatar_config && t - u.last_seen >= house.sleepMs);
  const characters = countBy(users.filter(u => u.avatar_config), u => charOf(parseJson(u.avatar_config, null)));
  const rooms = { living: 0, kitchen: 0, hall: 0, closet: 0 };
  for (const u of online) { const r = roomAt(house.positions.get(u.id)); if (r) rooms[r]++; }
  const walkedRows = db.prepare("SELECT user_id, n FROM counters WHERE key = 'walked'").all();
  const walked = Object.fromEntries(walkedRows.map(r => [r.user_id, r.n]));
  const walkedTotal = sumBy(walkedRows, r => r.n);
  const doodlesNow = sumBy(users, u => parseJson(u.sleep_doodles, []).length);

  // ---------------------------------------------------------------- kitchen
  const dishes = db.prepare('SELECT * FROM dishes').all();
  const ings = db.prepare('SELECT * FROM ingredients').all();
  const ingsByDish = countBy(ings, i => i.dish_id);
  const dishStatus = { NEEDS_COOK: 0, INGREDIENTS_NEEDED: 0, READY: 0 };
  for (const d of dishes) {
    const mine = ings.filter(i => i.dish_id === d.id);
    if (!d.cook_user_id) dishStatus.NEEDS_COOK++;
    else if (mine.some(i => !i.is_bought)) dishStatus.INGREDIENTS_NEEDED++;
    else dishStatus.READY++;
  }
  const aisles = Object.fromEntries(AISLES.map(a => [a, { bought: 0, toBuy: 0 }]));
  for (const i of ings) (aisles[i.aisle] ?? aisles.OTHER)[i.is_bought ? 'bought' : 'toBuy']++;
  const biggestDish = dishes.map(d => ({ name: d.name, n: ingsByDish[d.id] ?? 0 })).sort((a, b) => b.n - a.n)[0] ?? null;

  // ---------------------------------------------------------------- gifts
  const assignments = db.prepare('SELECT is_purchased FROM santa_assignments').all();
  const wishes = db.prepare('SELECT user_id, claimed_by_user_id, is_purchased, url FROM wishlist_items').all();
  const othersWishes = wishes.filter(w => w.user_id !== me);
  const wishesPer = countBy(wishes, w => w.user_id);
  const participants = assignments.length || users.length;

  // ---------------------------------------------------------------- tree
  const ornaments = db.prepare('SELECT user_id, type, label, is_topper FROM tree_ornaments').all();
  const hung = ornaments.filter(o => !o.is_topper);
  const topper = ornaments.find(o => o.is_topper);
  const ornTypes = countBy(hung, o => o.type);
  const kinds = { classic: 0, chaotic: 0 };
  for (const o of hung) kinds[ORNAMENT_TYPES[o.type]?.kind ?? 'chaotic']++;

  // ---------------------------------------------------------------- stockings
  const stockings = db.prepare('SELECT id, cuff_name FROM stockings').all();
  const sitems = db.prepare('SELECT stocking_id, type, trinket FROM stocking_items').all();
  const sealed = t < settings.event_datetime;
  const perStocking = countBy(sitems, i => i.stocking_id);
  const fullest = stockings.map(s => ({ name: s.cuff_name, n: perStocking[s.id] ?? 0 })).sort((a, b) => b.n - a.n)[0] ?? null;

  // ---------------------------------------------------------------- wall
  const strokes = db.prepare('SELECT user_id, color, path_data, stamp_type, created_at FROM canvas_strokes').all();
  const lines = strokes.filter(s => !s.stamp_type);
  const stamps = strokes.filter(s => s.stamp_type);
  const ink = sumBy(lines, s => pathLength(parseJson(s.path_data, [])));

  // ---------------------------------------------------------------- chat
  const chat = db.prepare('SELECT user_id, kind, text, created_at FROM chat_messages').all();
  const said = chat.filter(m => m.kind === 'user');
  const emoji = {};
  let words = 0, hoho = 0, questions = 0, shouting = 0;
  for (const m of said) {
    for (const e of m.text.match(/\p{Extended_Pictographic}\uFE0F?/gu) ?? []) emoji[e] = (emoji[e] ?? 0) + 1;
    words += (m.text.match(/\S+/g) ?? []).length;
    hoho += (m.text.match(/\bho\W*ho\b/gi) ?? []).length;
    if (m.text.includes('?')) questions++;
    if (/!!|[A-Z]{5,}/.test(m.text)) shouting++;
  }
  const longest = said.reduce((a, m) => (m.text.length > (a?.text.length ?? 0) ? m : a), null);

  // ---------------------------------------------------------------- chaos events
  const events = db.prepare('SELECT kind, user_id, created_at FROM events ORDER BY created_at').all();
  const ev = countBy(events, e => e.kind);
  // minutes spent under Grinch rule, from the on/off log (plus the current stretch)
  let grinchMs = 0, onSince = null;
  for (const e of events) {
    if (e.kind === 'grinch-on' && onSince == null) onSince = e.created_at;
    if (e.kind === 'grinch-off' && onSince != null) { grinchMs += e.created_at - onSince; onSince = null; }
  }
  if (onSince != null && settings.grinch_mode_active) grinchMs += t - onSince;

  // ---------------------------------------------------------------- activity over time (viewer's local days/hours)
  const activity = [
    ['chat', said.map(m => m.created_at)],
    ['drawing', strokes.map(s => s.created_at)],
    ['tree', db.prepare('SELECT created_at FROM tree_ornaments').all().map(r => r.created_at)],
    ['kitchen', [...dishes, ...ings].map(r => r.created_at)],
    ['gifts', [...db.prepare('SELECT created_at FROM wishlist_items').all(), ...db.prepare('SELECT created_at FROM stocking_items').all()].map(r => r.created_at)],
  ];
  const DAYS = 14;
  const todayStart = (() => { const d = local(t); d.setUTCHours(0, 0, 0, 0); return d.getTime() + tzOffset * 60_000; })();
  const days = Array.from({ length: DAYS }, (_, i) => {
    const start = todayStart - (DAYS - 1 - i) * DAY;
    const d = local(start);
    return { start, label: `${d.getUTCMonth() + 1}/${d.getUTCDate()}`, weekday: d.getUTCDay() };
  });
  const daily = days.map(d => ({ label: d.label, ...Object.fromEntries(activity.map(([k]) => [k, 0])) }));
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0)); // [weekday][hour]
  for (const [k, stamps2] of activity) {
    for (const at of stamps2) {
      const idx = Math.floor((at - days[0].start) / DAY);
      if (idx >= 0 && idx < DAYS) daily[idx][k]++;
      const d = local(at);
      heat[d.getUTCDay()][d.getUTCHours()]++;
    }
  }
  const firstActivity = Math.min(...users.map(u => u.created_at));

  // ---------------------------------------------------------------- arcade mini-game
  const miniRows = db.prepare("SELECT * FROM minigame_scores WHERE game = 'lemmings' ORDER BY score DESC, updated_at ASC").all();
  const byUser = {};
  for (const r of miniRows) byUser[r.user_id] = (byUser[r.user_id] ?? 0) + r.score;
  const levelsCleared = new Set(miniRows.map(r => r.level_id)).size;
  const elvesSaved = sumBy(miniRows, r => r.saved);
  const topRow = miniRows[0] ?? null;

  return {
    at: t,
    house: { name: settings.house_name, event: settings.event_datetime, since: Number.isFinite(firstActivity) ? firstActivity : t },
    people: {
      members: users.length,
      online: online.length,
      asleep: asleep.length,
      hosts: users.filter(u => u.is_admin).length,
      newest: users.at(-1)?.display_name ?? null,
      founder: users[0]?.display_name ?? null,
      characters: top(characters, 16).map(c => ({ ...c, name: CHARACTERS[c.key] ?? c.key })),
      rooms,
      walkedTotal,
      walkers: named(top(walked, 8)),
      doodlesNow,
    },
    kitchen: {
      dishes: dishes.length,
      byCategory: DISH_CATEGORIES.map(c => ({ key: c, n: dishes.filter(d => d.category === c).length })),
      status: dishStatus,
      ingredients: ings.length,
      bought: ings.filter(i => i.is_bought).length,
      claimedIngredients: ings.filter(i => i.claimed_by_user_id).length,
      aisles: AISLES.map(a => ({ key: a, ...aisles[a] })),
      cooks: named(top(countBy(dishes.filter(d => d.cook_user_id), d => d.cook_user_id), 6)),
      shoppers: named(top(countBy(ings.filter(i => i.is_bought && i.claimed_by_user_id), i => i.claimed_by_user_id), 6)),
      biggestDish,
      emptyDishes: dishes.filter(d => !ingsByDish[d.id]).length,
    },
    gifts: {
      drawn: !!settings.is_drawn,
      participants,
      bought: assignments.filter(a => a.is_purchased).length,
      budgetCap: settings.budget_cap,
      wishes: wishes.length,
      wishesWithLinks: wishes.filter(w => w.url).length,
      wishers: Object.keys(wishesPer).length,
      belowMin: users.filter(u => (wishesPer[u.id] ?? 0) < WISHLIST_MIN).length,
      othersWishes: othersWishes.length,
      othersClaimed: othersWishes.filter(w => w.claimed_by_user_id).length,
      othersPurchased: othersWishes.filter(w => w.is_purchased).length,
      pile: assignments.filter(a => a.is_purchased).length + wishes.filter(w => w.is_purchased).length,
    },
    tree: {
      ornaments: hung.length,
      capacity: users.length * MAX_ORNAMENTS_PER_USER,
      kinds,
      types: Object.keys(ORNAMENT_TYPES).map(k => ({ key: k, name: ORNAMENT_TYPES[k].label, n: ornTypes[k] ?? 0 })),
      decorators: named(top(countBy(hung, o => o.user_id), 6)),
      withNotes: hung.filter(o => o.label).length,
      topper: topper ? { type: topper.type, owner: nameOf[topper.user_id] ?? null } : null,
      topperChanges: (ev.topper ?? 0) + (ev['topper-steal'] ?? 0),
      topperSteals: ev['topper-steal'] ?? 0,
    },
    stockings: {
      hung: stockings.length,
      members: users.length,
      items: sitems.length,
      notes: sitems.filter(i => i.type === 'NOTE').length,
      trinkets: sitems.filter(i => i.type === 'TRINKET').length,
      coal: sitems.filter(i => i.type === 'COAL').length,
      sealed,
      trinketMix: sealed ? null : top(countBy(sitems.filter(i => i.trinket), i => i.trinket), 8),
      fullest,
    },
    wall: {
      strokes: lines.length,
      stamps: stamps.length,
      ink,
      colors: top(countBy(lines, s => s.color.toLowerCase()), 10),
      stampTypes: DRAW_STAMPS.map(k => ({ key: k, n: stamps.filter(s => s.stamp_type === k).length })),
      artists: named(top(countBy(strokes.filter(s => s.user_id), s => s.user_id), 6)),
    },
    chat: {
      messages: said.length,
      system: chat.length - said.length,
      words,
      hoho,
      questions,
      shouting,
      emoji: top(emoji, 10),
      talkers: named(top(countBy(said.filter(m => m.user_id), m => m.user_id), 6)),
      longest: longest ? { name: nameOf[longest.user_id] ?? 'Someone', length: longest.text.length } : null,
    },
    chaos: {
      grinchActive: !!settings.grinch_mode_active,
      grinchFlips: (ev['grinch-on'] ?? 0) + (ev['grinch-off'] ?? 0),
      grinchMinutes: Math.round(grinchMs / 60_000),
      pokes: ev.poke ?? 0,
      doodles: (ev['doodle:sharpie-mustache'] ?? 0) + (ev['doodle:sharpie-unibrow'] ?? 0),
      mustaches: ev['doodle:sharpie-mustache'] ?? 0,
      unibrows: ev['doodle:sharpie-unibrow'] ?? 0,
      wakeUps: (ev.wake ?? 0) + (ev['wake-doodled'] ?? 0),
      teleports: ev.teleport ?? 0,
    },
    arcade: {
      wins: ev['lemmings-win'] ?? 0,
      levelsCleared,
      totalLevels: LEMMINGS_LEVELS.length,
      elvesSaved,
      topScore: topRow ? { name: nameOf[topRow.user_id] ?? 'Someone', levelId: topRow.level_id, score: topRow.score } : null,
      leaders: named(top(byUser, 6)),
    },
    activity: { daily, heat, series: activity.map(([k]) => k) },
  };
}
