// Invite code + name + PIN auth. Tokens are opaque random strings stored in `sessions`.
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { id, now } from './schema.js';
import { SPAWN } from '../shared/world.js';

export class AuthError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const failures = new Map(); // ip -> {count, until}
const MAX_FAILS = 10;
const WINDOW_MS = 10 * 60_000;

function checkRate(ip) {
  const f = failures.get(ip);
  if (f && f.until > now() && f.count >= MAX_FAILS) throw new AuthError('Too many attempts — try again in a few minutes', 429);
}
function recordFail(ip) {
  const f = failures.get(ip);
  if (!f || f.until < now()) failures.set(ip, { count: 1, until: now() + WINDOW_MS });
  else f.count++;
}

export function hashPin(pin) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pin, salt, 32).toString('hex')}`;
}
export function verifyPin(pin, stored) {
  const [salt, hash] = stored.split(':');
  const a = Buffer.from(hash, 'hex');
  const b = scryptSync(pin, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

const cleanName = n => (typeof n === 'string' ? n.trim().replace(/\s+/g, ' ') : '');
const validPin = p => typeof p === 'string' && /^\d{4,8}$/.test(p);

function newSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions(token, user_id, created_at) VALUES (?, ?, ?)').run(token, userId, now());
  return token;
}

export function register(db, { name, pin, inviteCode, expectedInvite, ip }) {
  checkRate(ip);
  if (typeof inviteCode !== 'string' || inviteCode.trim().toUpperCase() !== expectedInvite.toUpperCase()) {
    recordFail(ip);
    throw new AuthError('That invite code does not open this door', 403);
  }
  const display = cleanName(name);
  if (display.length < 1 || display.length > 24) throw new AuthError('Name must be 1–24 characters');
  if (!validPin(pin)) throw new AuthError('PIN must be 4–8 digits');
  const key = display.toLowerCase();
  if (db.prepare('SELECT 1 FROM users WHERE name_key = ?').get(key)) throw new AuthError('That name is taken — log in instead, or pick another', 409);
  const isFirst = db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
  const userId = id();
  const jitter = () => (Math.random() - 0.5) * 80;
  db.prepare(`INSERT INTO users(id, display_name, name_key, pin_hash, is_admin, pos_x, pos_y, last_seen, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(userId, display, key, hashPin(pin), isFirst ? 1 : 0, SPAWN.x + jitter(), SPAWN.y + jitter() / 2, now(), now());
  return { token: newSession(db, userId), userId };
}

export function login(db, { name, pin, ip }) {
  checkRate(ip);
  const user = db.prepare('SELECT * FROM users WHERE name_key = ?').get(cleanName(name).toLowerCase());
  if (!user || !validPin(pin) || !verifyPin(pin, user.pin_hash)) {
    recordFail(ip);
    throw new AuthError('Name or PIN is wrong', 401);
  }
  return { token: newSession(db, user.id), userId: user.id };
}

export function logout(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  return { ok: true };
}

export function userForToken(db, token) {
  if (typeof token !== 'string' || token.length > 100) return null;
  return db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token) ?? null;
}
