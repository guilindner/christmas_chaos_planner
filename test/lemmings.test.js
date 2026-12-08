import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CELL, FIELD, LEMMINGS_LEVELS, levelById } from '../shared/lemmings/levels.js';
import { LemmingsGame, SAFE_FALL, TICK_HZ, computeScore, maxLevelScore } from '../shared/lemmings/engine.js';
import { hotspotById, isWalkable } from '../shared/world.js';
import { openDb } from '../server/db.js';
import { House } from '../server/house.js';
import { register } from '../server/auth.js';
import { computeStats } from '../server/stats.js';

function makeCustomLevel(shapes, overrides = {}) {
  return {
    id: 'test-level',
    index: 0,
    name: 'Test Level',
    subtitle: 'Unit test',
    tip: '',
    theme: 'attic',
    total: 1,
    required: 1,
    timeSec: 120,
    minReleaseRate: 50,
    spawnDir: 1,
    spawn: { x: 80, y: 180 },
    exit: { x: 560, y: 240 },
    skills: { climber: 5, floater: 5, bomber: 5, blocker: 5, builder: 5, basher: 5, miner: 5, digger: 5 },
    shapes,
    ...overrides,
  };
}

function stepUntil(game, ticks, fn) {
  for (let t = 0; t < ticks && game.status === 'playing'; t++) {
    game.step();
    fn?.(game, t);
  }
}

function spawnSingleElf(level, props = {}) {
  const g = new LemmingsGame(level);
  g.spawned = level.total;
  const elf = {
    id: g.nextElfId++,
    x: 100,
    y: 200,
    dir: 1,
    action: 'walker',
    fallDist: 0,
    isClimber: false,
    isFloater: false,
    bomberTicks: null,
    actionTick: 0,
    bricksBuilt: 0,
    emptyStrokes: 0,
    alive: true,
    ...props,
  };
  g.elves.push(elf);
  return { g, elf };
}

test('walker steps up <= 6px and turns around on walls > 6px', () => {
  const lvl = makeCustomLevel([
    { type: 'rect', x: 50, y: 200, w: 200, h: 40, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 110, y: 195, w: 20, h: 5, cell: CELL.TERRAIN, material: 'snow' }, // 5px step
    { type: 'rect', x: 150, y: 180, w: 20, h: 20, cell: CELL.TERRAIN, material: 'snow' }, // 20px wall
  ], { exit: { x: 580, y: 200 } });

  const { g, elf } = spawnSingleElf(lvl, { x: 100, y: 200 });
  let minY = elf.y;
  stepUntil(g, 100, () => { if (elf.y < minY) minY = elf.y; });
  assert.equal(minY, 195); // climbed onto the 5px step
  assert.equal(elf.y, 200); // walked back down after bouncing
  assert.equal(elf.dir, -1); // bounced off the 20px wall at x=150
  assert.ok(elf.x < 110);
});

test('faller splats above SAFE_FALL unless Floater is assigned', () => {
  const shapes = [
    { type: 'rect', x: 40, y: 100, w: 120, h: 20, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 40, y: 220, w: 300, h: 30, cell: CELL.TERRAIN, material: 'snow' }, // 120px drop (> 64)
  ];
  const g1 = makeCustomLevel(shapes, { exit: { x: 320, y: 220 } });
  const a = spawnSingleElf(g1, { x: 155, y: 100 });
  stepUntil(a.g, 100);
  assert.equal(a.g.lost, 1);
  assert.equal(a.g.status, 'lost');

  const g2 = makeCustomLevel(shapes, { exit: { x: 260, y: 220 } });
  const b = spawnSingleElf(g2, { x: 155, y: 100 });
  assert.equal(b.g.assignSkill(b.elf.id, 'floater'), true);
  stepUntil(b.g, 260);
  assert.equal(b.g.saved, 1);
  assert.equal(b.g.status, 'won');
  assert.ok(SAFE_FALL === 64);
});

test('climber scales vertical walls and reverses off ceiling overhangs', () => {
  const lvl = makeCustomLevel([
    { type: 'rect', x: 40, y: 220, w: 260, h: 30, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 150, y: 170, w: 30, h: 50, cell: CELL.TERRAIN, material: 'snow' },
  ], { exit: { x: 250, y: 220 } });
  const { g, elf } = spawnSingleElf(lvl, { x: 120, y: 220 });
  assert.equal(g.assignSkill(elf.id, 'climber'), true);
  stepUntil(g, 300);
  assert.equal(g.saved, 1);

  const overhang = makeCustomLevel([
    { type: 'rect', x: 40, y: 220, w: 260, h: 30, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 150, y: 170, w: 30, h: 50, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 120, y: 185, w: 30, h: 10, cell: CELL.TERRAIN, material: 'snow' }, // overhang
  ], { exit: { x: 60, y: 220 } });
  const c = spawnSingleElf(overhang, { x: 130, y: 220 });
  c.g.assignSkill(c.elf.id, 'climber');
  stepUntil(c.g, 200);
  assert.equal(c.g.saved, 1); // hit overhang, dropped, walked left to exit
});

test('blocker turns oncoming elves and falls when floor beneath is dug', () => {
  const lvl = makeCustomLevel([
    { type: 'rect', x: 40, y: 220, w: 300, h: 25, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 40, y: 265, w: 300, h: 25, cell: CELL.TERRAIN, material: 'snow' },
  ], { total: 2, required: 2, exit: { x: 60, y: 220 } });
  const { g, elf: blk } = spawnSingleElf(lvl, { x: 200, y: 220 });
  const walker = {
    id: g.nextElfId++,
    x: 160,
    y: 220,
    dir: 1,
    action: 'walker',
    fallDist: 0,
    isClimber: false,
    isFloater: false,
    bomberTicks: null,
    actionTick: 0,
    bricksBuilt: 0,
    emptyStrokes: 0,
    alive: true,
  };
  g.elves.push(walker);
  assert.equal(g.assignSkill(blk.id, 'blocker'), true);
  assert.equal(g.assignSkill(blk.id, 'digger'), false); // blockers only accept bomber
  stepUntil(g, 200);
  assert.equal(walker.dir, -1); // turned by blocker
  assert.equal(g.saved, 1);

  // Removing floor beneath blocker makes it fall safely onto lower ledge
  g.carveRect(blk.x - 6, 220, 12, 25);
  stepUntil(g, 40);
  assert.equal(blk.action, 'walker');
  assert.equal(blk.y, 265);
});

test('builder builds 12 candy-cane steps across hazard gaps', () => {
  const lvl = makeCustomLevel([
    { type: 'rect', x: 40, y: 220, w: 100, h: 40, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 140, y: 280, w: 40, h: 40, cell: CELL.HAZARD, material: 'cocoa' },
    { type: 'rect', x: 180, y: 200, w: 120, h: 60, cell: CELL.TERRAIN, material: 'snow' },
  ], { exit: { x: 240, y: 200 } });
  const { g, elf } = spawnSingleElf(lvl, { x: 135, y: 220 });
  assert.equal(g.assignSkill(elf.id, 'builder'), true);
  stepUntil(g, 200);
  assert.equal(g.saved, 1);
});

test('basher, miner, and digger carve terrain and clink off steel', () => {
  const bashLvl = makeCustomLevel([
    { type: 'rect', x: 40, y: 220, w: 200, h: 40, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 130, y: 180, w: 15, h: 40, cell: CELL.STEEL, material: 'steel' },
  ], { exit: { x: 55, y: 220 } });
  const b = spawnSingleElf(bashLvl, { x: 115, y: 220 });
  b.g.assignSkill(b.elf.id, 'basher');
  stepUntil(b.g, 120);
  assert.equal(b.g.saved, 1); // clinked off steel, turned around to exit at 55

  const digLvl = makeCustomLevel([
    { type: 'rect', x: 40, y: 180, w: 160, h: 15, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 100, y: 195, w: 40, h: 15, cell: CELL.STEEL, material: 'steel' },
  ], { exit: { x: 55, y: 180 } });
  const d = spawnSingleElf(digLvl, { x: 115, y: 180 });
  d.g.assignSkill(d.elf.id, 'digger');
  stepUntil(d.g, 120);
  assert.equal(d.elf.action, 'walker'); // stopped digging when hitting steel at y=195
  assert.equal(d.g.hasSteelInRect(100, 195, 40, 15), true);

  const mineLvl = makeCustomLevel([
    { type: 'rect', x: 40, y: 180, w: 200, h: 60, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 150, y: 195, w: 30, h: 20, cell: CELL.STEEL, material: 'steel' },
  ], { exit: { x: 500, y: 300 } });
  const m = spawnSingleElf(mineLvl, { x: 120, y: 180 });
  m.g.assignSkill(m.elf.id, 'miner');
  let sawClink = false;
  stepUntil(m.g, 120, g => {
    if (g.consumeEvents().some(e => e.type === 'clink')) sawClink = true;
  });
  assert.equal(sawClink, true);
  assert.equal(m.elf.dir, -1);
});

test('bomber carves destructible terrain while preserving steel', () => {
  const lvl = makeCustomLevel([
    { type: 'rect', x: 40, y: 200, w: 120, h: 30, cell: CELL.TERRAIN, material: 'snow' },
    { type: 'rect', x: 95, y: 205, w: 20, h: 20, cell: CELL.STEEL, material: 'steel' },
  ]);
  const { g, elf } = spawnSingleElf(lvl, { x: 100, y: 200 });
  assert.equal(g.assignSkill(elf.id, 'blocker'), true);
  assert.equal(g.assignSkill(elf.id, 'bomber'), true);
  stepUntil(g, 110);
  assert.equal(g.lost, 1);
  assert.equal(g.cellAt(88, 202), CELL.EMPTY); // snow carved
  assert.equal(g.cellAt(100, 210), CELL.STEEL); // steel preserved
});

test('release rate clamping, nuke, and deterministic score calculation', () => {
  const lvl = levelById('chimney-drop');
  const g = new LemmingsGame(lvl);
  assert.equal(g.setReleaseRate(10), lvl.minReleaseRate);
  assert.equal(g.setReleaseRate(120), 99);
  stepUntil(g, 60);
  assert.ok(g.elves.length > 0);
  assert.equal(g.nuke(), true);
  stepUntil(g, 100);
  assert.equal(g.status, 'lost');

  const perfect = computeScore(lvl, lvl.total, 60, lvl.skills);
  assert.equal(perfect.stars, 3);
  assert.ok(perfect.score <= maxLevelScore(lvl));
  const minPass = computeScore(lvl, lvl.required, 0, {});
  assert.equal(minPass.stars, 1);
  assert.ok(minPass.score < perfect.score);
});

test('all 6 Christmas levels are deterministically solvable', () => {
  const scripts = {
    'chimney-drop': {
      dig: g => {
        const e = g.elves.find(e => e.action === 'walker' && e.x >= 200);
        return e ? g.assignSkill(e.id, 'digger') : false;
      },
    },
    'gingerbread-wall': {
      bash: g => {
        const e = g.elves.find(e => e.action === 'walker' && e.x >= 320);
        return e ? g.assignSkill(e.id, 'basher') : false;
      },
    },
    'cocoa-crossing': {
      block: g => {
        const e = g.elves.find(e => e.id === 2 && e.action === 'walker' && e.x >= 180);
        return e ? g.assignSkill(e.id, 'blocker') : false;
      },
      b1: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.x >= 246);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      b2: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.x >= 290 && e.y <= 210);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      free: g => {
        const e1 = g.elves.find(e => e.id === 1);
        const blk = g.elves.find(e => e.action === 'blocker');
        return (!e1 || e1.x >= 355) && blk ? g.assignSkill(blk.id, 'bomber') : false;
      },
    },
    'candy-cavern': {
      mine: g => {
        const e = g.elves.find(e => e.action === 'walker' && e.y === 150 && e.x >= 305 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'miner') : false;
      },
      bash: g => {
        const e = g.elves.find(e => e.action === 'walker' && e.y === 270 && e.x >= 485 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'basher') : false;
      },
    },
    'chimney-tower': {
      block: g => {
        const e = g.elves.find(e => e.id === 2 && e.action === 'walker' && e.x >= 150 && e.y === 250);
        return e ? g.assignSkill(e.id, 'blocker') : false;
      },
      b1: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.x >= 180);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      b2: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.x >= 224 && e.y <= 230);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      bash: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'builder' && e.x >= 265 && e.y <= 212 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'basher') : false;
      },
      b3: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.x >= 412 && e.x <= 420 && e.y === 250 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      b4: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.x >= 455 && e.y <= 230 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      free: g => {
        const e1 = g.elves.find(e => e.id === 1);
        const blk = g.elves.find(e => e.action === 'blocker');
        return (!e1 || e1.x >= 505) && blk ? g.assignSkill(blk.id, 'bomber') : false;
      },
    },
    'grinch-gauntlet': {
      bash: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.y === 165 && e.x >= 312 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'basher') : false;
      },
      block: g => {
        const e = g.elves.find(e => e.id === 2 && e.action === 'walker' && e.y === 165 && e.x >= 375 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'blocker') : false;
      },
      b1: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.y === 165 && e.x >= 402 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      b2: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.y <= 145 && e.x >= 445 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'builder') : false;
      },
      dig: g => {
        const e = g.elves.find(e => e.id === 1 && e.action === 'walker' && e.y === 165 && e.x >= 520 && e.dir === 1);
        return e ? g.assignSkill(e.id, 'digger') : false;
      },
      free: g => {
        const e1 = g.elves.find(e => e.id === 1);
        const blk = g.elves.find(e => e.action === 'blocker');
        return (!e1 || e1.y >= 220) && blk ? g.assignSkill(blk.id, 'bomber') : false;
      },
    },
  };

  assert.equal(LEMMINGS_LEVELS.length, 6);
  for (const lvl of LEMMINGS_LEVELS) {
    assert.ok(lvl.spawn.x > 0 && lvl.spawn.x < FIELD.width);
    assert.ok(lvl.exit.x > 0 && lvl.exit.x < FIELD.width);
    const g = new LemmingsGame(lvl);
    const done = new Set();
    stepUntil(g, lvl.timeSec * TICK_HZ, () => {
      for (const [k, fn] of Object.entries(scripts[lvl.id])) {
        if (!done.has(k) && fn(g)) done.add(k);
      }
    });
    assert.equal(g.status, 'won', `Expected ${lvl.id} to be solvable, got ${g.status} (${g.saved}/${lvl.required})`);
    assert.ok(g.saved >= lvl.required);
  }
});

test('arcade hotspot is walkable and server minigame.score validates & persists records', () => {
  const arcade = hotspotById('arcade');
  assert.ok(arcade);
  assert.equal(isWalkable(arcade.at.x, arcade.at.y), true);

  const db = openDb(':memory:');
  const chatMessages = [];
  const io = {
    emit(ev, payload) { if (ev === 'chat') chatMessages.push(payload); },
    volatile: { emit() {} },
  };
  const house = new House(db, io, { sleepHours: 8 });
  try {
    const reg = name => register(db, { name, pin: '1234', inviteCode: 'X', expectedInvite: 'X', ip: name }).userId;
    const user = id => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    const act = (id, type, p) => house.action(user(id), type, p);

    const a = reg('Ana');
    const b = reg('Bo');

    const tp = act(a, 'teleport', { hotspot: 'arcade' });
    assert.deepEqual(tp, arcade.at);

    assert.throws(() => act(a, 'minigame.score', { levelId: 'unknown', saved: 10, timeLeft: 10, stars: 3, score: 100 }), /Unknown level/);
    assert.throws(() => act(a, 'minigame.score', { levelId: 'chimney-drop', saved: 2, timeLeft: 10, stars: 1, score: 100 }), /Invalid saved/);
    assert.throws(() => act(a, 'minigame.score', { levelId: 'chimney-drop', saved: 10, timeLeft: 50, stars: 3, score: 999999 }), /Invalid score/);

    const r1 = act(a, 'minigame.score', { levelId: 'chimney-drop', saved: 10, timeLeft: 70, stars: 3, score: 2100 });
    assert.equal(r1.improved, true);
    assert.equal(r1.isHouseRecord, true);
    assert.ok(chatMessages.some(m => m.text.includes('Ana') && m.text.includes('Chimney Drop')));

    // Lower score does not overwrite personal best
    const r2 = act(a, 'minigame.score', { levelId: 'chimney-drop', saved: 8, timeLeft: 20, stars: 1, score: 1100 });
    assert.equal(r2.improved, false);
    assert.equal(r2.score, 2100);

    // Another player beating the record announces a new house record
    const r3 = act(b, 'minigame.score', { levelId: 'chimney-drop', saved: 10, timeLeft: 80, stars: 3, score: 2200 });
    assert.equal(r3.improved, true);
    assert.equal(r3.isHouseRecord, true);

    const snap = house.snapshotFor(a);
    assert.equal(snap.minigameScores.length, 2);
    assert.equal(snap.minigameScores[0].userName, 'Bo');
    assert.equal(snap.minigameScores[0].score, 2200);

    const stats = computeStats(house, a);
    assert.equal(stats.arcade.wins, 3);
    assert.equal(stats.arcade.levelsCleared, 1);
    assert.equal(stats.arcade.topScore.name, 'Bo');
    assert.equal(stats.arcade.topScore.score, 2200);
  } finally {
    house.close();
  }
});
