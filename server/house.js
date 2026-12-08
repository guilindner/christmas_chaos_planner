// Domain logic for the shared house: personalized state snapshots (privacy filtering),
// validated actions, presence, and real-time fan-out over Socket.io.
import { id, now, getSettings, setSetting, tx, logEvent, bumpCounter } from './schema.js';
import { computeStats } from './stats.js';
import { drawSecretSanta } from './santa.js';
import {
  AISLES, DISH_CATEGORIES, DISH_STATUS, AVATAR_OPTIONS, DIRECTIONS, ORNAMENT_TYPES, TOPPER_TYPES, MAX_ORNAMENTS_PER_USER,
  STOCKING_PATTERNS, STOCKING_ITEM_TYPES, TRINKETS, MIN_STOCKING_SLOTS, WISHLIST_MAX, GRINCH_COOLDOWN_MS,
  CHAT_HISTORY, CHAT_MAX_LEN, WALL_CANVAS, POSITION_HZ, MINIGAME_ID,
} from '../shared/constants.js';
import { WORLD, hotspotById, distance, isWalkable } from '../shared/world.js';
import { levelById } from '../shared/lemmings/levels.js';
import { maxLevelScore } from '../shared/lemmings/engine.js';

export class ActionError extends Error {}
const fail = msg => { throw new ActionError(msg); };

const str = (v, max, { required = true, name = 'Value' } = {}) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) fail(`${name} is required`);
  if (s.length > max) fail(`${name} is too long (max ${max})`);
  return s;
};
const oneOf = (v, list, name) => (list.includes(v) ? v : fail(`Invalid ${name}`));
const unit = v => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fail('Invalid position'));
const color = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fail('Invalid color'));
const parseJson = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

export class House {
  constructor(db, io, { sleepHours = 8 } = {}) {
    this.db = db;
    this.io = io;
    this.sleepMs = sleepHours * 3_600_000;
    this.sleepHours = sleepHours;
    /** userId -> Set<socket> */
    this.sockets = new Map();
    /** userId -> {x,y,dir,moving} live positions */
    this.positions = new Map();
    this.dirtyPositions = new Set();
    this.walked = new Map(); // userId -> world units walked since the last flush to the counters table
    this.lastChat = new Map();
    this.liveStrokes = new Map(); // strokeId -> {userId, color, size, stamp, points}
    this.stateTimer = null;

    for (const u of db.prepare('SELECT id, pos_x, pos_y FROM users').all()) {
      this.positions.set(u.id, { x: u.pos_x, y: u.pos_y, dir: 'down', moving: false });
    }
    this.tick = setInterval(() => this.flushPositions(), 1000 / POSITION_HZ);
    this.persistTimer = setInterval(() => this.persistPositions(), 10_000);
  }

  close() {
    clearInterval(this.tick);
    clearInterval(this.persistTimer);
    clearTimeout(this.stateTimer);
    this.persistPositions();
  }

  // ---------------------------------------------------------------- presence

  isOnline(userId) { return (this.sockets.get(userId)?.size ?? 0) > 0; }

  connect(socket, user) {
    const first = !this.isOnline(user.id);
    if (!this.sockets.has(user.id)) this.sockets.set(user.id, new Set());
    this.sockets.get(user.id).add(socket);
    if (!this.positions.has(user.id)) this.positions.set(user.id, { x: user.pos_x, y: user.pos_y, dir: 'down', moving: false });
    this.dirtyPositions.add(user.id); // announce where they are even before they move

    if (first) {
      const wasAsleep = now() - user.last_seen >= this.sleepMs && user.avatar_config;
      const doodles = parseJson(user.sleep_doodles, []);
      if (doodles.length) {
        this.db.prepare("UPDATE users SET sleep_doodles = '[]' WHERE id = ?").run(user.id);
        socket.emit('wake', { doodles });
        this.systemChat(`🫣 ${user.display_name} woke up and found ${describeDoodles(doodles)} on their face!`);
        logEvent(this.db, 'wake-doodled', user.id);
      } else if (wasAsleep) {
        this.systemChat(`🥱 ${user.display_name} peeled themselves off the floor.`);
        logEvent(this.db, 'wake', user.id);
      }
      this.touch(user.id);
    }

    socket.emit('hello', {
      me: user.id,
      serverNow: now(),
      sleepHours: this.sleepHours,
      chat: this.db.prepare(
        `SELECT m.id, m.user_id AS userId, m.kind, m.text, m.created_at AS at
         FROM chat_messages m ORDER BY created_at DESC LIMIT ?`).all(CHAT_HISTORY).reverse(),
      strokes: this.db.prepare('SELECT * FROM canvas_strokes ORDER BY created_at').all().map(strokeOut),
      positions: this.allPositions(),
    });
    socket.emit('state', this.snapshotFor(user.id));
    this.scheduleState();
  }

  disconnect(socket, userId) {
    const set = this.sockets.get(userId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) {
      this.sockets.delete(userId);
      const p = this.positions.get(userId);
      if (p) { p.moving = false; this.dirtyPositions.add(userId); }
      this.persistPositions();
      this.touch(userId);
      this.scheduleState();
    }
  }

  /** Positions for every user, including people who registered but have never connected. */
  allPositions() {
    for (const u of this.db.prepare('SELECT id, pos_x, pos_y FROM users').all()) {
      if (!this.positions.has(u.id)) this.positions.set(u.id, { x: u.pos_x, y: u.pos_y, dir: 'down', moving: false });
    }
    return Object.fromEntries(this.positions);
  }

  touch(userId) {
    this.db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(now(), userId);
  }

  move(userId, p) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    const x = Math.max(0, Math.min(WORLD.width, p.x));
    const y = Math.max(0, Math.min(WORLD.height, p.y));
    const dir = DIRECTIONS.includes(p.dir) ? p.dir : 'down';
    const prev = this.positions.get(userId);
    if (prev) {
      const d = Math.hypot(x - prev.x, y - prev.y);
      if (d > 0 && d < 120) this.walked.set(userId, (this.walked.get(userId) ?? 0) + d); // bigger jumps are teleports
    }
    this.positions.set(userId, { x, y, dir, moving: !!p.moving });
    this.dirtyPositions.add(userId);
  }

  flushPositions() {
    if (!this.dirtyPositions.size) return;
    const batch = {};
    for (const uid of this.dirtyPositions) batch[uid] = this.positions.get(uid);
    this.dirtyPositions.clear();
    this.io.volatile.emit('positions', batch);
  }

  persistPositions() {
    for (const [uid, d] of this.walked) bumpCounter(this.db, 'walked', uid, d);
    this.walked.clear();
    const upd = this.db.prepare('UPDATE users SET pos_x = ?, pos_y = ? WHERE id = ?');
    for (const uid of this.sockets.keys()) {
      const p = this.positions.get(uid);
      if (p) upd.run(p.x, p.y, uid);
      this.touch(uid);
    }
  }

  // ---------------------------------------------------------------- state

  /** Debounced: re-send every connected user their personalized snapshot. */
  scheduleState() {
    if (this.stateTimer) return;
    this.stateTimer = setTimeout(() => {
      this.stateTimer = null;
      for (const [uid, set] of this.sockets) {
        const snap = this.snapshotFor(uid);
        for (const s of set) s.emit('state', snap);
      }
    }, 30);
  }

  snapshotFor(me) {
    const db = this.db;
    const settings = getSettings(db);
    const users = db.prepare('SELECT * FROM users ORDER BY created_at').all();
    const nameOf = Object.fromEntries(users.map(u => [u.id, u.display_name]));

    const usersOut = users.map(u => ({
      id: u.id,
      name: u.display_name,
      isAdmin: !!u.is_admin,
      avatar: parseJson(u.avatar_config, null),
      online: this.isOnline(u.id),
      lastSeen: u.last_seen,
      doodles: parseJson(u.sleep_doodles, []),
    }));

    // Kitchen
    const ingredients = db.prepare('SELECT * FROM ingredients ORDER BY created_at').all();
    const dishes = db.prepare('SELECT * FROM dishes ORDER BY created_at').all().map(d => {
      const ings = ingredients.filter(i => i.dish_id === d.id).map(i => ({
        id: i.id, dishId: i.dish_id, name: i.name, quantity: i.quantity, aisle: i.aisle,
        isBought: !!i.is_bought, claimedBy: i.claimed_by_user_id,
      }));
      let status = DISH_STATUS.READY;
      if (!d.cook_user_id) status = DISH_STATUS.NEEDS_COOK;
      else if (ings.some(i => !i.isBought)) status = DISH_STATUS.INGREDIENTS_NEEDED;
      return { id: d.id, name: d.name, category: d.category, cookId: d.cook_user_id, createdBy: d.created_by, status, ingredients: ings };
    });

    // Gift exchange — privacy rules enforced here.
    const wishlistRows = db.prepare('SELECT * FROM wishlist_items ORDER BY created_at').all();
    const wishlists = {};
    for (const u of users) wishlists[u.id] = [];
    for (const w of wishlistRows) {
      const item = { id: w.id, title: w.title, url: w.url, notes: w.notes };
      if (w.user_id !== me) {
        // Non-owners learn only whether it is taken, and whether they took it.
        item.claimed = !!w.claimed_by_user_id;
        item.claimedByMe = w.claimed_by_user_id === me;
        item.purchased = !!w.is_purchased;
      }
      // Owner: claimed_by_user_id / is_purchased are stripped entirely.
      wishlists[w.user_id]?.push(item);
    }
    const mine = db.prepare('SELECT * FROM santa_assignments WHERE giver_user_id = ?').get(me);
    const mySanta = mine
      ? { receiverId: mine.receiver_user_id, receiverName: nameOf[mine.receiver_user_id], isPurchased: !!mine.is_purchased }
      : null;
    const giftPile =
      db.prepare('SELECT COUNT(*) AS n FROM santa_assignments WHERE is_purchased = 1').get().n +
      db.prepare('SELECT COUNT(*) AS n FROM wishlist_items WHERE is_purchased = 1').get().n;

    // Tree
    const ornaments = db.prepare('SELECT * FROM tree_ornaments ORDER BY created_at').all().map(o => ({
      id: o.id, userId: o.user_id, userName: nameOf[o.user_id], type: o.type, x: o.pos_x, y: o.pos_y,
      label: o.label, isTopper: !!o.is_topper,
    }));

    // Stockings — contents sealed until event_datetime, and only ever shown to the owner.
    const sealed = now() < settings.event_datetime;
    const items = db.prepare('SELECT * FROM stocking_items ORDER BY created_at').all();
    const stockings = db.prepare('SELECT * FROM stockings ORDER BY slot_index').all().map(s => {
      const its = items.filter(i => i.stocking_id === s.id);
      const out = {
        id: s.id, userId: s.user_id, slot: s.slot_index, pattern: s.pattern,
        primary: s.primary_color, secondary: s.secondary_color, cuffName: s.cuff_name,
        count: its.length, hasCoal: its.some(i => i.type === 'COAL'),
        iStuffed: its.filter(i => i.sender_user_id === me).length,
      };
      if (!sealed && s.user_id === me) {
        out.items = its.map(i => ({ id: i.id, type: i.type, trinket: i.trinket, message: i.message, at: i.created_at }));
      }
      return out;
    });
    const stockingSlots = Math.max(MIN_STOCKING_SLOTS, users.length + 2);

    // Mini-game high scores (public within the house)
    const minigameScores = db.prepare('SELECT * FROM minigame_scores ORDER BY score DESC, updated_at ASC').all().map(r => ({
      game: r.game,
      levelId: r.level_id,
      userId: r.user_id,
      userName: nameOf[r.user_id] ?? 'Someone',
      score: r.score,
      saved: r.saved,
      total: r.total,
      timeLeft: r.time_left,
      stars: r.stars,
      at: r.updated_at,
    }));

    return {
      serverNow: now(),
      settings: {
        houseName: settings.house_name,
        grinch: settings.grinch_mode_active,
        grinchBy: settings.grinch_toggled_by ? nameOf[settings.grinch_toggled_by] ?? 'Someone' : null,
        grinchAt: settings.grinch_last_toggled_at,
        eventAt: settings.event_datetime,
        budgetCap: settings.budget_cap,
        exclusions: settings.exclusions,
        isDrawn: settings.is_drawn,
      },
      users: usersOut,
      dishes,
      wishlists,
      mySanta,
      giftPile,
      ornaments,
      stockings,
      stockingSlots,
      stockingsSealed: sealed,
      minigameScores,
    };
  }

  // ---------------------------------------------------------------- chat

  chat(user, text) {
    const t = str(text, CHAT_MAX_LEN, { name: 'Message' });
    const last = this.lastChat.get(user.id) ?? 0;
    if (now() - last < 400) fail('Slow down, Rudolph');
    this.lastChat.set(user.id, now());
    this.saveChat({ userId: user.id, kind: 'user', text: t });
  }

  systemChat(text) {
    this.saveChat({ userId: null, kind: 'system', text });
  }

  saveChat({ userId, kind, text }) {
    const msg = { id: id(), userId, kind, text, at: now() };
    this.db.prepare('INSERT INTO chat_messages(id, user_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(msg.id, userId, kind, text, msg.at);
    // Keep the table bounded.
    this.db.prepare(`DELETE FROM chat_messages WHERE id NOT IN
      (SELECT id FROM chat_messages ORDER BY created_at DESC LIMIT 500)`).run();
    this.io.emit('chat', msg);
  }

  // ---------------------------------------------------------------- drawing wall

  strokeLive(user, s) {
    if (!s || typeof s.strokeId !== 'string' || s.strokeId.length > 64) return;
    const pts = sanitizePoints(s.points, 400);
    if (!pts.length) return;
    let live = this.liveStrokes.get(s.strokeId);
    if (!live) {
      const settings = getSettings(this.db);
      const c = safeColor(s.color, settings.grinch_mode_active);
      live = { userId: user.id, color: c, size: clampSize(s.size), points: [], startedAt: now() };
      this.liveStrokes.set(s.strokeId, live);
    }
    if (live.userId !== user.id) return;
    if (live.points.length + pts.length > 5000) return;
    live.points.push(...pts);
    this.broadcastExcept(user.id, 'stroke:live', { strokeId: s.strokeId, color: live.color, size: live.size, points: pts });
  }

  strokeEnd(user, s) {
    const live = this.liveStrokes.get(s?.strokeId);
    if (!live || live.userId !== user.id) return;
    this.liveStrokes.delete(s.strokeId);
    this.saveStroke({ userId: user.id, points: live.points, color: live.color, size: live.size, stamp: null, strokeId: s.strokeId });
  }

  stamp(user, s) {
    const pts = sanitizePoints([[s?.x, s?.y]], 1);
    if (!pts.length || typeof s.stamp !== 'string' || s.stamp.length > 8) fail('Invalid stamp');
    this.saveStroke({ userId: user.id, points: pts, color: '#000000', size: clampSize(s.size), stamp: s.stamp, strokeId: id() });
  }

  saveStroke({ userId, points, color, size, stamp, strokeId }) {
    if (!points.length) return;
    const row = { id: strokeId, user_id: userId, path_data: JSON.stringify(points), color, brush_size: size, stamp_type: stamp, created_at: now() };
    this.db.prepare(`INSERT OR REPLACE INTO canvas_strokes(id, user_id, path_data, color, brush_size, stamp_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(row.id, row.user_id, row.path_data, row.color, row.brush_size, row.stamp_type, row.created_at);
    this.io.emit('stroke:done', strokeOut(row));
  }

  broadcastExcept(userId, event, payload) {
    for (const [uid, set] of this.sockets) if (uid !== userId) for (const s of set) s.volatile.emit(event, payload);
  }

  // ---------------------------------------------------------------- actions

  /** Entry point for every validated mutation. Returns optional data for the ack. */
  action(user, type, p = {}) {
    const fn = ACTIONS[type];
    if (!fn) fail('Unknown action');
    const fresh = this.db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    if (!fresh) fail('Your account no longer exists');
    const result = fn.call(this, fresh, p ?? {});
    this.scheduleState();
    return result;
  }

  /** Privacy-safe aggregate numbers for the dashboard, personalized only to hide the viewer's own wish claims. */
  stats(user, opts = {}) {
    this.persistPositions();
    const tz = Number(opts?.tzOffset);
    return computeStats(this, user.id, { tzOffset: Number.isFinite(tz) && Math.abs(tz) <= 840 ? tz : 0 });
  }

  requireAdmin(user) { if (!user.is_admin) fail('Only the host can do that'); }
}

function describeDoodles(doodles) {
  const names = { 'sharpie-mustache': 'a sharpie mustache', 'sharpie-unibrow': 'a sharpie unibrow' };
  return [...new Set(doodles)].map(d => names[d] ?? d).join(' and ');
}

function sanitizePoints(points, max) {
  if (!Array.isArray(points)) return [];
  const out = [];
  for (const p of points.slice(0, max)) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    out.push([
      Math.round(Math.max(0, Math.min(WALL_CANVAS.width, p[0])) * 10) / 10,
      Math.round(Math.max(0, Math.min(WALL_CANVAS.height, p[1])) * 10) / 10,
    ]);
  }
  return out;
}
const clampSize = s => (Number.isFinite(s) ? Math.max(1, Math.min(60, s)) : 6);
function safeColor(c, grinch) {
  const ok = typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  if (!ok) return '#111111';
  if (grinch) {
    // Grinch mode: force palette to greens/black by remapping red/blue channels down.
    const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    const isGreenish = g >= r && g >= b;
    const isDark = r + g + b < 120;
    if (!isGreenish && !isDark) return '#2ecc40';
  }
  return c;
}
const strokeOut = r => ({
  id: r.id, userId: r.user_id, points: parseJson(r.path_data, []), color: r.color, size: r.brush_size, stamp: r.stamp_type, at: r.created_at,
});

const ACTIONS = {
  // ---------------- avatar
  'avatar.save'(user, { avatar }) {
    const a = {};
    for (const [k, opts] of Object.entries(AVATAR_OPTIONS)) a[k] = oneOf(avatar?.[k], opts, k);
    this.db.prepare('UPDATE users SET avatar_config = ? WHERE id = ?').run(JSON.stringify(a), user.id);
  },

  // ---------------- kitchen
  'dish.add'(user, p) {
    const name = str(p.name, 80, { name: 'Dish name' });
    const category = oneOf(p.category, DISH_CATEGORIES, 'category');
    const dishId = id();
    this.db.prepare('INSERT INTO dishes(id, name, category, cook_user_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(dishId, name, category, p.cookMe ? user.id : null, user.id, now());
    return { id: dishId };
  },
  'dish.update'(user, p) {
    const d = this.db.prepare('SELECT * FROM dishes WHERE id = ?').get(p.id) ?? fail('Dish not found');
    const name = str(p.name ?? d.name, 80, { name: 'Dish name' });
    const category = oneOf(p.category ?? d.category, DISH_CATEGORIES, 'category');
    this.db.prepare('UPDATE dishes SET name = ?, category = ? WHERE id = ?').run(name, category, d.id);
  },
  'dish.delete'(user, p) {
    const d = this.db.prepare('SELECT * FROM dishes WHERE id = ?').get(p.id) ?? fail('Dish not found');
    if (!user.is_admin && d.created_by !== user.id && d.cook_user_id !== user.id) fail('Only the creator, the cook or the host can delete this dish');
    this.db.prepare('DELETE FROM dishes WHERE id = ?').run(d.id);
  },
  'dish.claim'(user, p) {
    const d = this.db.prepare('SELECT * FROM dishes WHERE id = ?').get(p.id) ?? fail('Dish not found');
    if (d.cook_user_id && d.cook_user_id !== user.id) fail('Someone else is already cooking this');
    this.db.prepare('UPDATE dishes SET cook_user_id = ? WHERE id = ?').run(d.cook_user_id ? null : user.id, d.id);
  },
  'ing.add'(user, p) {
    this.db.prepare('SELECT id FROM dishes WHERE id = ?').get(p.dishId) ?? fail('Dish not found');
    const ingId = id();
    this.db.prepare(`INSERT INTO ingredients(id, dish_id, name, quantity, aisle, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(ingId, p.dishId, str(p.name, 80, { name: 'Ingredient' }), str(p.quantity ?? '', 40, { required: false }),
        oneOf(p.aisle ?? 'OTHER', AISLES, 'aisle'), now());
    return { id: ingId };
  },
  'ing.update'(user, p) {
    const i = this.db.prepare('SELECT * FROM ingredients WHERE id = ?').get(p.id) ?? fail('Ingredient not found');
    this.db.prepare('UPDATE ingredients SET name = ?, quantity = ?, aisle = ? WHERE id = ?').run(
      str(p.name ?? i.name, 80, { name: 'Ingredient' }), str(p.quantity ?? i.quantity, 40, { required: false }),
      oneOf(p.aisle ?? i.aisle, AISLES, 'aisle'), i.id);
  },
  'ing.delete'(user, p) {
    this.db.prepare('DELETE FROM ingredients WHERE id = ?').run(p.id);
  },
  'ing.claim'(user, p) {
    const i = this.db.prepare('SELECT * FROM ingredients WHERE id = ?').get(p.id) ?? fail('Ingredient not found');
    if (i.claimed_by_user_id && i.claimed_by_user_id !== user.id) fail('Someone else is already buying this');
    this.db.prepare('UPDATE ingredients SET claimed_by_user_id = ? WHERE id = ?').run(i.claimed_by_user_id ? null : user.id, i.id);
  },
  'ing.bought'(user, p) {
    const i = this.db.prepare('SELECT * FROM ingredients WHERE id = ?').get(p.id) ?? fail('Ingredient not found');
    const bought = !!p.value;
    this.db.prepare('UPDATE ingredients SET is_bought = ?, claimed_by_user_id = COALESCE(claimed_by_user_id, ?) WHERE id = ?')
      .run(bought ? 1 : 0, bought ? user.id : null, i.id);
  },

  // ---------------- gift exchange
  'wish.add'(user, p) {
    const n = this.db.prepare('SELECT COUNT(*) AS n FROM wishlist_items WHERE user_id = ?').get(user.id).n;
    if (n >= WISHLIST_MAX) fail(`Wishlists are capped at ${WISHLIST_MAX} items — be choosy!`);
    const url = str(p.url ?? '', 500, { required: false, name: 'Link' });
    if (url && !/^https?:\/\//i.test(url)) fail('Links must start with http:// or https://');
    this.db.prepare('INSERT INTO wishlist_items(id, user_id, title, url, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id(), user.id, str(p.title, 100, { name: 'Title' }), url || null, str(p.notes ?? '', 200, { required: false }), now());
  },
  'wish.update'(user, p) {
    const w = this.db.prepare('SELECT * FROM wishlist_items WHERE id = ? AND user_id = ?').get(p.id, user.id) ?? fail('Item not found');
    const url = str(p.url ?? w.url ?? '', 500, { required: false, name: 'Link' });
    if (url && !/^https?:\/\//i.test(url)) fail('Links must start with http:// or https://');
    this.db.prepare('UPDATE wishlist_items SET title = ?, url = ?, notes = ? WHERE id = ?')
      .run(str(p.title ?? w.title, 100, { name: 'Title' }), url || null, str(p.notes ?? w.notes, 200, { required: false }), w.id);
  },
  'wish.delete'(user, p) {
    this.db.prepare('DELETE FROM wishlist_items WHERE id = ? AND user_id = ?').run(p.id, user.id);
  },
  'wish.claim'(user, p) {
    const w = this.db.prepare('SELECT * FROM wishlist_items WHERE id = ?').get(p.id) ?? fail('Item not found');
    if (w.user_id === user.id) fail('Nice try — you cannot claim your own wish');
    if (w.claimed_by_user_id && w.claimed_by_user_id !== user.id) fail('Someone already claimed this one');
    const release = w.claimed_by_user_id === user.id;
    this.db.prepare('UPDATE wishlist_items SET claimed_by_user_id = ?, is_purchased = ? WHERE id = ?')
      .run(release ? null : user.id, release ? 0 : w.is_purchased, w.id);
  },
  'wish.purchased'(user, p) {
    const w = this.db.prepare('SELECT * FROM wishlist_items WHERE id = ?').get(p.id) ?? fail('Item not found');
    if (w.user_id === user.id) fail('Not yours to mark');
    if (w.claimed_by_user_id && w.claimed_by_user_id !== user.id) fail('Someone else claimed this one');
    const v = !!p.value;
    this.db.prepare('UPDATE wishlist_items SET claimed_by_user_id = ?, is_purchased = ? WHERE id = ?').run(user.id, v ? 1 : 0, w.id);
    if (v && !w.is_purchased) this.io.emit('gift', { at: now() });
  },
  'santa.purchased'(user, p) {
    const a = this.db.prepare('SELECT * FROM santa_assignments WHERE giver_user_id = ?').get(user.id) ?? fail('No Secret Santa assignment yet');
    const v = !!p.value;
    this.db.prepare('UPDATE santa_assignments SET is_purchased = ? WHERE id = ?').run(v ? 1 : 0, a.id);
    if (v && !a.is_purchased) this.io.emit('gift', { at: now() });
  },
  'admin.settings'(user, p) {
    this.requireAdmin(user);
    if (p.budgetCap !== undefined) {
      const b = Number(p.budgetCap);
      if (!Number.isFinite(b) || b < 0 || b > 100000) fail('Invalid budget');
      setSetting(this.db, 'budget_cap', Math.round(b * 100) / 100);
    }
    if (p.eventAt !== undefined) {
      const t = Number(p.eventAt);
      if (!Number.isFinite(t) || t < 0) fail('Invalid event date');
      setSetting(this.db, 'event_datetime', t);
    }
    if (p.houseName !== undefined) setSetting(this.db, 'house_name', str(p.houseName, 60, { name: 'House name' }));
    if (p.exclusions !== undefined) {
      if (!Array.isArray(p.exclusions)) fail('Invalid exclusions');
      const ids = new Set(this.db.prepare('SELECT id FROM users').all().map(u => u.id));
      const ex = p.exclusions
        .filter(e => Array.isArray(e) && e.length === 2 && ids.has(e[0]) && ids.has(e[1]) && e[0] !== e[1])
        .slice(0, 100);
      setSetting(this.db, 'exclusions', ex);
    }
  },
  'admin.draw'(user) {
    this.requireAdmin(user);
    const settings = getSettings(this.db);
    const ids = this.db.prepare('SELECT id FROM users').all().map(u => u.id);
    if (ids.length < 3) fail('You need at least 3 people for a Secret Santa');
    const result = drawSecretSanta(ids, settings.exclusions);
    if (!result) fail('No valid draw exists with these exclusions — remove some and try again');
    tx(this.db, () => {
      this.db.prepare('DELETE FROM santa_assignments').run();
      const ins = this.db.prepare('INSERT INTO santa_assignments(id, giver_user_id, receiver_user_id) VALUES (?, ?, ?)');
      for (const [g, r] of result) ins.run(id(), g, r);
      setSetting(this.db, 'is_drawn', true);
    });
    this.systemChat('🎅 The Secret Santa names have been drawn! Visit the tree to see who you got.');
    logEvent(this.db, 'santa-draw', user.id);
  },
  'admin.resetDraw'(user) {
    this.requireAdmin(user);
    tx(this.db, () => {
      this.db.prepare('DELETE FROM santa_assignments').run();
      setSetting(this.db, 'is_drawn', false);
    });
    this.systemChat('🎅 The host tore up the Secret Santa draw. Stand by for a redraw.');
  },
  'admin.setAdmin'(user, p) {
    this.requireAdmin(user);
    if (p.userId === user.id && !p.value) fail('You cannot demote yourself');
    this.db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(p.value ? 1 : 0, p.userId);
  },

  // ---------------- tree
  'orn.add'(user, p) {
    const type = oneOf(p.type, Object.keys(ORNAMENT_TYPES), 'ornament');
    const n = this.db.prepare('SELECT COUNT(*) AS n FROM tree_ornaments WHERE user_id = ? AND is_topper = 0').get(user.id).n;
    if (n >= MAX_ORNAMENTS_PER_USER) fail(`Max ${MAX_ORNAMENTS_PER_USER} ornaments each — move or remove one first`);
    this.db.prepare('INSERT INTO tree_ornaments(id, user_id, type, pos_x, pos_y, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id(), user.id, type, unit(p.x), unit(p.y), str(p.label ?? '', 60, { required: false }), now());
  },
  'orn.move'(user, p) {
    const o = this.db.prepare('SELECT * FROM tree_ornaments WHERE id = ? AND user_id = ? AND is_topper = 0').get(p.id, user.id) ?? fail('You can only move your own ornaments');
    this.db.prepare('UPDATE tree_ornaments SET pos_x = ?, pos_y = ? WHERE id = ?').run(unit(p.x), unit(p.y), o.id);
  },
  'orn.update'(user, p) {
    const o = this.db.prepare('SELECT * FROM tree_ornaments WHERE id = ? AND user_id = ?').get(p.id, user.id) ?? fail('You can only edit your own ornaments');
    this.db.prepare('UPDATE tree_ornaments SET label = ? WHERE id = ?').run(str(p.label ?? '', 60, { required: false }), o.id);
  },
  'orn.delete'(user, p) {
    const o = this.db.prepare('SELECT * FROM tree_ornaments WHERE id = ?').get(p.id) ?? fail('Ornament not found');
    if (o.user_id !== user.id && !user.is_admin) fail('You can only remove your own ornaments');
    this.db.prepare('DELETE FROM tree_ornaments WHERE id = ?').run(o.id);
  },
  'orn.topper'(user, p) {
    const type = oneOf(p.type, TOPPER_TYPES, 'topper');
    const label = str(p.label ?? '', 60, { required: false });
    const prev = this.db.prepare('SELECT t.*, u.display_name FROM tree_ornaments t JOIN users u ON u.id = t.user_id WHERE is_topper = 1').get();
    tx(this.db, () => {
      this.db.prepare('DELETE FROM tree_ornaments WHERE is_topper = 1').run();
      this.db.prepare('INSERT INTO tree_ornaments(id, user_id, type, pos_x, pos_y, label, is_topper, created_at) VALUES (?, ?, ?, 0.5, 0, ?, 1, ?)')
        .run(id(), user.id, type, label, now());
    });
    const nice = type.replace(/-/g, ' ');
    logEvent(this.db, prev && prev.user_id !== user.id ? 'topper-steal' : 'topper', user.id);
    this.systemChat(prev && prev.user_id !== user.id
      ? `👑 ${user.display_name} knocked ${prev.display_name}'s topper off the tree and crowned it with a ${nice}!`
      : `👑 ${user.display_name} put a ${nice} on top of the tree.`);
  },

  // ---------------- stockings
  'stocking.hang'(user, p) {
    const slots = Math.max(MIN_STOCKING_SLOTS, this.db.prepare('SELECT COUNT(*) AS n FROM users').get().n + 2);
    const slot = Number(p.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= slots) fail('Invalid hook');
    const pattern = oneOf(p.pattern, STOCKING_PATTERNS, 'pattern');
    const primary = color(p.primary), secondary = color(p.secondary);
    const cuff = str(p.cuffName ?? user.display_name, 14, { name: 'Cuff name' });
    const mine = this.db.prepare('SELECT * FROM stockings WHERE user_id = ?').get(user.id);
    const taken = this.db.prepare('SELECT * FROM stockings WHERE slot_index = ?').get(slot);
    if (taken && taken.user_id !== user.id) fail('That hook is taken');
    if (mine) {
      this.db.prepare('UPDATE stockings SET slot_index = ?, pattern = ?, primary_color = ?, secondary_color = ?, cuff_name = ? WHERE id = ?')
        .run(slot, pattern, primary, secondary, cuff, mine.id);
    } else {
      this.db.prepare('INSERT INTO stockings(id, user_id, slot_index, pattern, primary_color, secondary_color, cuff_name) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id(), user.id, slot, pattern, primary, secondary, cuff);
    }
  },
  'stocking.stuff'(user, p) {
    const s = this.db.prepare('SELECT * FROM stockings WHERE id = ?').get(p.stockingId) ?? fail('Stocking not found');
    if (s.user_id === user.id) fail('Stuffing your own stocking? Bold. But no.');
    const type = oneOf(p.type, STOCKING_ITEM_TYPES, 'item type');
    const n = this.db.prepare('SELECT COUNT(*) AS n FROM stocking_items WHERE stocking_id = ? AND sender_user_id = ?').get(s.id, user.id).n;
    if (n >= 5) fail('You already put 5 things in this stocking');
    const trinket = type === 'TRINKET' ? oneOf(p.trinket, TRINKETS, 'trinket') : null;
    const message = str(p.message ?? '', 280, { required: type === 'NOTE', name: 'Note' });
    this.db.prepare('INSERT INTO stocking_items(id, stocking_id, sender_user_id, type, trinket, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id(), s.id, user.id, type, trinket, message, now());
  },

  // ---------------- chaos
  'grinch.toggle'(user) {
    const settings = getSettings(this.db);
    const p = this.positions.get(user.id);
    const box = hotspotById('fusebox');
    if (!p || distance(p, box.at) > box.radius + 30) fail('You have to actually walk to the fuse box');
    const wait = settings.grinch_last_toggled_at + GRINCH_COOLDOWN_MS - now();
    if (wait > 0) fail(`The breaker is still warm — wait ${Math.ceil(wait / 1000)}s`);
    const on = !settings.grinch_mode_active;
    setSetting(this.db, 'grinch_mode_active', on);
    setSetting(this.db, 'grinch_toggled_by', user.id);
    setSetting(this.db, 'grinch_last_toggled_at', now());
    this.io.emit('grinch', { on, by: user.id, byName: user.display_name, at: now() });
    logEvent(this.db, on ? 'grinch-on' : 'grinch-off', user.id);
    this.systemChat(on
      ? '💚 *CLUNK* Someone flipped the breaker. GRINCH MODE IS ACTIVE. Follow the green footprints…'
      : '🎄 *CLUNK* Christmas has been restored! Grinch mode is off.');
  },
  'sleeper.poke'(user, p) {
    const t = this.db.prepare('SELECT * FROM users WHERE id = ?').get(p.userId) ?? fail('Nobody there');
    if (this.isOnline(t.id) || now() - t.last_seen < this.sleepMs) fail('They are not asleep');
    this.io.emit('bubble', { userId: t.id, text: '*SNORT*', kind: 'snort' });
    logEvent(this.db, 'poke', user.id);
  },
  'sleeper.doodle'(user, p) {
    const t = this.db.prepare('SELECT * FROM users WHERE id = ?').get(p.userId) ?? fail('Nobody there');
    if (this.isOnline(t.id) || now() - t.last_seen < this.sleepMs) fail('They are not asleep');
    const doodle = oneOf(p.doodle ?? 'sharpie-mustache', ['sharpie-mustache', 'sharpie-unibrow'], 'doodle');
    const doodles = parseJson(t.sleep_doodles, []);
    if (doodles.includes(doodle)) fail('Already doodled — have some mercy');
    doodles.push(doodle);
    this.db.prepare('UPDATE users SET sleep_doodles = ? WHERE id = ?').run(JSON.stringify(doodles), t.id);
    this.io.emit('bubble', { userId: t.id, text: '*mmmph*', kind: 'snort' });
    logEvent(this.db, `doodle:${doodle}`, user.id);
  },
  'teleport'(user, p) {
    // Mobile quick-jump: move straight to a hotspot's floor point.
    const h = hotspotById(p.hotspot) ?? fail('Unknown spot');
    if (!isWalkable(h.at.x, h.at.y)) fail('Blocked');
    this.move(user.id, { x: h.at.x, y: h.at.y, dir: 'up', moving: false });
    logEvent(this.db, 'teleport', user.id);
    return { x: h.at.x, y: h.at.y };
  },

  // ---------------- arcade mini-game
  'minigame.score'(user, p) {
    const game = oneOf(p.game ?? MINIGAME_ID, [MINIGAME_ID], 'game');
    const level = levelById(p.levelId) ?? fail('Unknown level');
    const saved = Number(p.saved);
    if (!Number.isInteger(saved) || saved < level.required || saved > level.total) fail('Invalid saved count');
    const timeLeft = Number(p.timeLeft);
    if (!Number.isInteger(timeLeft) || timeLeft < 0 || timeLeft > level.timeSec) fail('Invalid time remaining');
    const stars = Number(p.stars ?? 1);
    if (!Number.isInteger(stars) || stars < 1 || stars > 3) fail('Invalid star rating');
    const score = Number(p.score);
    if (!Number.isInteger(score) || score < 0 || score > maxLevelScore(level)) fail('Invalid score');

    const prevBest = this.db.prepare('SELECT MAX(score) AS best FROM minigame_scores WHERE game = ? AND level_id = ?')
      .get(game, level.id)?.best ?? 0;
    const mine = this.db.prepare('SELECT * FROM minigame_scores WHERE game = ? AND level_id = ? AND user_id = ?')
      .get(game, level.id, user.id);
    const improved = !mine || score > mine.score || (score === mine.score && stars > mine.stars);
    const t = now();

    if (improved) {
      if (mine) {
        this.db.prepare('UPDATE minigame_scores SET score = ?, saved = ?, total = ?, time_left = ?, stars = ?, updated_at = ? WHERE id = ?')
          .run(score, saved, level.total, timeLeft, stars, t, mine.id);
      } else {
        this.db.prepare('INSERT INTO minigame_scores(id, game, level_id, user_id, score, saved, total, time_left, stars, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(id(), game, level.id, user.id, score, saved, level.total, timeLeft, stars, t);
      }
    }

    logEvent(this.db, 'lemmings-win', user.id);
    const isHouseRecord = score > prevBest;
    if (isHouseRecord) {
      this.systemChat(`🕹️ ${user.display_name} set a new Elf Lemmings record on "${level.name}" (${saved}/${level.total} saved, ${score} pts)!`);
    }
    return { improved, isHouseRecord, score: Math.max(score, mine?.score ?? 0) };
  },
};
