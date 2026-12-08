import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, getSettings } from '../server/db.js';
import { House } from '../server/house.js';
import { register } from '../server/auth.js';

let db, house;
const io = { emit() {}, volatile: { emit() {} } };
const reg = name => register(db, { name, pin: '1234', inviteCode: 'X', expectedInvite: 'X', ip: name }).userId;
const user = id => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const act = (id, type, p) => house.action(user(id), type, p);

beforeEach(() => { db = openDb(':memory:'); house = new House(db, io, { sleepHours: 8 }); });
afterEach(() => house.close());

test('first user is admin, others are not', () => {
  const a = reg('Ana'), b = reg('Bo');
  assert.equal(user(a).is_admin, 1);
  assert.equal(user(b).is_admin, 0);
  assert.throws(() => act(b, 'admin.draw'), /host/);
});

test('wishlist owner never learns who claimed or bought', () => {
  const a = reg('Ana'), b = reg('Bo');
  act(a, 'wish.add', { title: 'Socks' });
  const wid = db.prepare('SELECT id FROM wishlist_items').get().id;
  act(b, 'wish.claim', { id: wid });
  act(b, 'wish.purchased', { id: wid, value: true });

  const own = house.snapshotFor(a).wishlists[a][0];
  assert.deepEqual(Object.keys(own).sort(), ['id', 'notes', 'title', 'url']);
  assert.ok(!JSON.stringify(house.snapshotFor(a)).includes('claimed'));

  const theirs = house.snapshotFor(b).wishlists[a][0];
  assert.equal(theirs.claimedByMe, true);
  assert.equal(theirs.purchased, true);
  assert.equal(house.snapshotFor(b).giftPile, 1);
  assert.throws(() => act(a, 'wish.claim', { id: wid }), /own wish/);
});

test('secret santa: each user only sees their own receiver, never their giver', () => {
  const ids = ['Ana', 'Bo', 'Cy', 'Di'].map(reg);
  act(ids[0], 'admin.draw');
  for (const id of ids) {
    const snap = house.snapshotFor(id);
    assert.ok(snap.mySanta.receiverId && snap.mySanta.receiverId !== id);
    assert.deepEqual(Object.keys(snap.mySanta).sort(), ['isPurchased', 'receiverId', 'receiverName']);
    assert.ok(!JSON.stringify(snap).includes('giver'));
  }
});

test('draw needs 3 people and fails cleanly when exclusions make it impossible', () => {
  const [a, b] = ['Ana', 'Bo'].map(reg);
  assert.throws(() => act(a, 'admin.draw'), /at least 3/);
  const c = reg('Cy');
  act(a, 'admin.settings', { exclusions: [[a, b], [a, c]] });
  assert.throws(() => act(a, 'admin.draw'), /No valid draw/);
  assert.equal(getSettings(db).is_drawn, false);
});

test('stockings are sealed before the event and only the owner sees contents after', () => {
  const a = reg('Ana'), b = reg('Bo');
  act(a, 'stocking.hang', { slot: 0, pattern: 'plain', primary: '#ff0000', secondary: '#ffffff', cuffName: 'Ana' });
  const sid = db.prepare('SELECT id FROM stockings').get().id;
  act(b, 'stocking.stuff', { stockingId: sid, type: 'COAL', message: 'you know why' });
  assert.throws(() => act(a, 'stocking.stuff', { stockingId: sid, type: 'NOTE', message: 'hi' }), /own stocking/);

  act(a, 'admin.settings', { eventAt: Date.now() + 86_400_000 });
  let s = house.snapshotFor(a).stockings[0];
  assert.equal(s.count, 1); assert.equal(s.hasCoal, true); assert.equal(s.items, undefined);

  act(a, 'admin.settings', { eventAt: Date.now() - 1000 });
  s = house.snapshotFor(a).stockings[0];
  assert.equal(s.items.length, 1);
  assert.ok(!JSON.stringify(s).includes(b), 'sender stays anonymous');
  assert.equal(house.snapshotFor(b).stockings[0].items, undefined);
});

test('grinch toggle requires being at the fuse box and has a cooldown', () => {
  const a = reg('Ana');
  house.move(a, { x: 1450, y: 900 });
  assert.throws(() => act(a, 'grinch.toggle'), /walk to the fuse box/);
  house.move(a, { x: 1700, y: 1000 });
  act(a, 'grinch.toggle');
  assert.equal(getSettings(db).grinch_mode_active, true);
  assert.throws(() => act(a, 'grinch.toggle'), /still warm/);
});

test('dish status is derived from cook + ingredients', () => {
  const a = reg('Ana');
  const { id } = act(a, 'dish.add', { name: 'Potatoes', category: 'SIDE' });
  const st = () => house.snapshotFor(a).dishes[0].status;
  assert.equal(st(), 'NEEDS_COOK');
  act(a, 'dish.claim', { id });
  assert.equal(st(), 'READY');
  const ing = act(a, 'ing.add', { dishId: id, name: 'Potato', quantity: '2kg', aisle: 'PRODUCE' });
  assert.equal(st(), 'INGREDIENTS_NEEDED');
  act(a, 'ing.bought', { id: ing.id, value: true });
  assert.equal(st(), 'READY');
});

test('topper is a single competitive slot', () => {
  const a = reg('Ana'), b = reg('Bo');
  act(a, 'orn.topper', { type: 'star' });
  act(b, 'orn.topper', { type: 'rubber-chicken' });
  const toppers = house.snapshotFor(a).ornaments.filter(o => o.isTopper);
  assert.equal(toppers.length, 1);
  assert.equal(toppers[0].userId, b);
});

test('sleepers can only be doodled while asleep; doodles clear on wake', () => {
  const a = reg('Ana'), b = reg('Bo');
  assert.throws(() => act(a, 'sleeper.doodle', { userId: b }), /not asleep/);
  db.prepare('UPDATE users SET last_seen = ?, avatar_config = ? WHERE id = ?').run(Date.now() - 9 * 3_600_000, '{}', b);
  act(a, 'sleeper.doodle', { userId: b, doodle: 'sharpie-mustache' });
  assert.deepEqual(JSON.parse(user(b).sleep_doodles), ['sharpie-mustache']);
  const emitted = [];
  const sock = { emit: (e, p) => emitted.push([e, p]) };
  house.connect(sock, user(b));
  assert.deepEqual(emitted.find(([e]) => e === 'wake')[1].doodles, ['sharpie-mustache']);
  assert.deepEqual(JSON.parse(user(b).sleep_doodles), []);
});

test('stats never reveal your own wish claims, sealed stocking contents, or who flipped the breaker', async () => {
  const { computeStats } = await import('../server/stats.js');
  const a = reg('Ana'), b = reg('Bo'), c = reg('Cy');
  act(a, 'wish.add', { title: 'Socks' });
  const wid = db.prepare('SELECT id FROM wishlist_items').get().id;
  act(b, 'wish.claim', { id: wid });
  assert.equal(computeStats(house, a).gifts.othersClaimed, 0, 'owner sees no claims on their own list');
  assert.equal(computeStats(house, c).gifts.othersClaimed, 1);

  act(a, 'stocking.hang', { slot: 0, pattern: 'plain', primary: '#c0392b', secondary: '#ffffff', cuffName: 'Ana' });
  const sid = db.prepare('SELECT id FROM stockings').get().id;
  act(b, 'stocking.stuff', { stockingId: sid, type: 'TRINKET', trinket: '🧸' });
  const s = computeStats(house, c);
  assert.equal(s.stockings.items, 1);
  assert.equal(s.stockings.trinketMix, null, 'contents stay sealed until the event');

  house.move(c, { x: 1700, y: 1000 });
  act(c, 'grinch.toggle');
  const after = computeStats(house, a);
  assert.equal(after.chaos.grinchFlips, 1);
  assert.ok(!JSON.stringify(after.chaos).includes(c) && !JSON.stringify(after.chaos).includes('Cy'));
});
