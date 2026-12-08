// Pure-JS deterministic Lemmings simulation engine (no DOM or Node dependencies).
import { FIELD, CELL, buildTerrainMask } from './levels.js';
import { LEMMINGS_SKILLS } from '../constants.js';

export const TICK_HZ = 20;
export const SAFE_FALL = 64;
export const MAX_STEP_UP = 6;
export const MAX_STEP_DOWN = 4;
export const BUILDER_BRICKS = 12;
export const BOMBER_TICKS = 100; // 5 seconds at 20 Hz

export const isSolid = cell => cell === CELL.TERRAIN || cell === CELL.STEEL || cell === CELL.BRIDGE;
export const isDestructible = cell => cell === CELL.TERRAIN || cell === CELL.BRIDGE;

/** Deterministic score & 1-3 star rating for a completed level. */
export function computeScore(level, saved, timeLeftSec, skillsLeft) {
  const unused = Object.values(skillsLeft ?? {}).reduce((a, n) => a + Math.max(0, n), 0);
  const clampedTime = Math.max(0, Math.min(level.timeSec, Math.floor(timeLeftSec)));
  const clampedSaved = Math.max(0, Math.min(level.total, saved));
  const perfectBonus = clampedSaved === level.total ? 500 : 0;
  const score = clampedSaved * 100 + clampedTime * 5 + unused * 25 + perfectBonus;
  let stars = 1;
  if (clampedSaved === level.total) stars = 3;
  else if (clampedSaved >= Math.ceil(level.total * 0.9) || clampedTime >= level.timeSec * 0.4) stars = 2;
  return { score, stars };
}

/** Upper bound for server-side score validation (matches computeScore). */
export function maxLevelScore(level) {
  return computeScore(level, level.total, level.timeSec, level.skills).score;
}

function spawnIntervalTicks(releaseRate) {
  return Math.max(4, Math.round(54 - releaseRate * 0.5));
}

export class LemmingsGame {
  constructor(level) {
    this.level = level;
    this.width = FIELD.width;
    this.height = FIELD.height;
    this.terrain = buildTerrainMask(level);
    this.skills = { ...level.skills };
    this.releaseRate = level.minReleaseRate;
    this.timeLeftTicks = level.timeSec * TICK_HZ;
    this.tickCount = 0;
    this.spawnTimer = 10; // first elf drops in quickly (0.5s)
    this.spawned = 0;
    this.saved = 0;
    this.lost = 0;
    this.nextElfId = 1;
    this.elves = [];
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
    this.paused = false;
    this.fastForward = false;
    this.nuked = false;
    this.events = [];
    this.terrainOps = [];
  }

  cellAt(x, y) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0) return CELL.STEEL;
    if (iy >= this.height) return CELL.EMPTY;
    return this.terrain[iy * this.width + ix];
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  consumeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  consumeTerrainOps() {
    const out = this.terrainOps;
    this.terrainOps = [];
    return out;
  }

  setReleaseRate(rate) {
    const r = Math.round(Number(rate));
    if (!Number.isFinite(r)) return this.releaseRate;
    this.releaseRate = Math.max(this.level.minReleaseRate, Math.min(99, r));
    return this.releaseRate;
  }

  nuke() {
    if (this.status !== 'playing' || this.nuked) return false;
    this.nuked = true;
    this.elves.forEach((elf, i) => {
      if (elf.alive && elf.bomberTicks == null) elf.bomberTicks = Math.max(10, 20 + i * 3);
    });
    return true;
  }

  canAssignSkill(elf, skill) {
    if (!elf || !elf.alive || !LEMMINGS_SKILLS.includes(skill)) return false;
    if ((this.skills[skill] ?? 0) <= 0) return false;
    if (skill === 'climber') return !elf.isClimber;
    if (skill === 'floater') return !elf.isFloater;
    if (skill === 'bomber') return elf.bomberTicks == null;
    if (elf.action === 'blocker') return false; // blockers only accept bomber
    if (skill === 'blocker') return elf.action !== 'faller' && elf.action !== 'climber';
    if (skill === 'builder' || skill === 'basher' || skill === 'miner' || skill === 'digger') {
      return elf.action !== 'faller' && elf.action !== 'climber' && elf.action !== skill;
    }
    return false;
  }

  /** Find closest live elf within radius, preferring one that can accept `selectedSkill`. */
  findElfAt(x, y, radius = 16, selectedSkill = null) {
    let bestEligible = null;
    let bestEligibleDist = Infinity;
    let bestAny = null;
    let bestAnyDist = Infinity;
    for (const elf of this.elves) {
      if (!elf.alive) continue;
      // Target around torso center (x, y - 5)
      const d = Math.hypot(elf.x - x, (elf.y - 5) - y);
      if (d > radius) continue;
      if (d < bestAnyDist) { bestAny = elf; bestAnyDist = d; }
      if (selectedSkill && this.canAssignSkill(elf, selectedSkill) && d < bestEligibleDist) {
        bestEligible = elf;
        bestEligibleDist = d;
      }
    }
    return bestEligible ?? bestAny;
  }

  assignSkill(elfId, skill) {
    if (this.status !== 'playing') return false;
    const elf = this.elves.find(e => e.id === elfId);
    if (!this.canAssignSkill(elf, skill)) return false;
    this.skills[skill] -= 1;
    if (skill === 'climber') elf.isClimber = true;
    else if (skill === 'floater') elf.isFloater = true;
    else if (skill === 'bomber') elf.bomberTicks = BOMBER_TICKS;
    else {
      elf.action = skill;
      elf.actionTick = 0;
      elf.bricksBuilt = 0;
      elf.emptyStrokes = 0;
    }
    this.emit('skill', { elfId: elf.id, skill, x: elf.x, y: elf.y });
    return true;
  }

  /** Carve a rectangular region of destructible pixels; returns true if anything was removed. */
  carveRect(x0, y0, w, h) {
    const sx = Math.max(0, Math.floor(x0));
    const sy = Math.max(0, Math.floor(y0));
    const ex = Math.min(this.width, Math.ceil(x0 + w));
    const ey = Math.min(this.height, Math.ceil(y0 + h));
    let carved = false;
    for (let y = sy; y < ey; y++) {
      const row = y * this.width;
      for (let x = sx; x < ex; x++) {
        if (isDestructible(this.terrain[row + x])) {
          this.terrain[row + x] = CELL.EMPTY;
          carved = true;
        }
      }
    }
    if (carved) this.terrainOps.push({ type: 'erasePatch', x: sx, y: sy, w: ex - sx, h: ey - sy });
    return carved;
  }

  carveCircle(cx, cy, rx, ry) {
    const sx = Math.max(0, Math.floor(cx - rx));
    const sy = Math.max(0, Math.floor(cy - ry));
    const ex = Math.min(this.width, Math.ceil(cx + rx + 1));
    const ey = Math.min(this.height, Math.ceil(cy + ry + 1));
    let carved = false;
    for (let y = sy; y < ey; y++) {
      const dy = (y - cy) / ry;
      const row = y * this.width;
      for (let x = sx; x < ex; x++) {
        const dx = (x - cx) / rx;
        if (dx * dx + dy * dy <= 1 && isDestructible(this.terrain[row + x])) {
          this.terrain[row + x] = CELL.EMPTY;
          carved = true;
        }
      }
    }
    if (carved) this.terrainOps.push({ type: 'erasePatch', x: sx, y: sy, w: ex - sx, h: ey - sy });
  }

  hasSteelInRect(x0, y0, w, h) {
    const sx = Math.max(0, Math.floor(x0));
    const sy = Math.max(0, Math.floor(y0));
    const ex = Math.min(this.width, Math.ceil(x0 + w));
    const ey = Math.min(this.height, Math.ceil(y0 + h));
    for (let y = sy; y < ey; y++) {
      const row = y * this.width;
      for (let x = sx; x < ex; x++) if (this.terrain[row + x] === CELL.STEEL) return true;
    }
    return false;
  }

  hasSolidInRect(x0, y0, w, h) {
    const sx = Math.max(0, Math.floor(x0));
    const sy = Math.max(0, Math.floor(y0));
    const ex = Math.min(this.width, Math.ceil(x0 + w));
    const ey = Math.min(this.height, Math.ceil(y0 + h));
    for (let y = sy; y < ey; y++) {
      const row = y * this.width;
      for (let x = sx; x < ex; x++) if (isSolid(this.terrain[row + x])) return true;
    }
    return false;
  }

  killElf(elf, eventType) {
    if (!elf.alive) return;
    elf.alive = false;
    this.lost += 1;
    this.emit(eventType, { x: elf.x, y: elf.y });
  }

  saveElf(elf) {
    if (!elf.alive) return;
    elf.alive = false;
    this.saved += 1;
    this.emit('saved', { x: elf.x, y: elf.y });
  }

  checkHazard(elf) {
    if (
      this.cellAt(elf.x, elf.y) === CELL.HAZARD ||
      this.cellAt(elf.x, elf.y - 1) === CELL.HAZARD ||
      this.cellAt(elf.x, elf.y - 2) === CELL.HAZARD
    ) {
      this.killElf(elf, 'hazard');
      return true;
    }
    return false;
  }

  turnOnBlockers(elf) {
    for (const b of this.elves) {
      if (!b.alive || b.id === elf.id || b.action !== 'blocker') continue;
      if (Math.abs(elf.y - b.y) > 8) continue;
      if (elf.dir === 1 && elf.x >= b.x - 8 && elf.x <= b.x) {
        elf.dir = -1;
        elf.x = b.x - 8;
        if (elf.action !== 'walker') elf.action = 'walker';
        return true;
      }
      if (elf.dir === -1 && elf.x <= b.x + 8 && elf.x >= b.x) {
        elf.dir = 1;
        elf.x = b.x + 8;
        if (elf.action !== 'walker') elf.action = 'walker';
        return true;
      }
    }
    return false;
  }

  /** Advance simulation by one 50ms tick. */
  step() {
    if (this.status !== 'playing') return;
    this.tickCount += 1;
    this.timeLeftTicks = Math.max(0, this.timeLeftTicks - 1);

    // Spawn new elves at the configured release rate until total or nuked.
    if (!this.nuked && this.spawned < this.level.total) {
      this.spawnTimer -= 1;
      if (this.spawnTimer <= 0) {
        this.spawned += 1;
        this.spawnTimer = spawnIntervalTicks(this.releaseRate);
        const elf = {
          id: this.nextElfId++,
          x: this.level.spawn.x,
          y: this.level.spawn.y,
          dir: this.level.spawnDir ?? 1,
          action: 'faller',
          fallDist: 0,
          isClimber: false,
          isFloater: false,
          bomberTicks: null,
          actionTick: 0,
          bricksBuilt: 0,
          emptyStrokes: 0,
          alive: true,
        };
        this.elves.push(elf);
        this.emit('spawn', { x: elf.x, y: elf.y });
      }
    }

    for (const elf of this.elves) {
      if (!elf.alive) continue;
      if (elf.bomberTicks != null) {
        elf.bomberTicks -= 1;
        if (elf.bomberTicks <= 0) {
          this.carveCircle(elf.x, elf.y - 5, 16, 18);
          this.killElf(elf, 'boom');
          continue;
        }
      }
      this.stepElf(elf);
    }

    this.elves = this.elves.filter(e => e.alive);

    const allResolved = (this.nuked || this.spawned >= this.level.total) && this.elves.length === 0;
    if (this.timeLeftTicks === 0 || allResolved) {
      this.status = this.saved >= this.level.required ? 'won' : 'lost';
      this.emit(this.status, { saved: this.saved, required: this.level.required });
    }
  }

  stepElf(elf) {
    if (this.checkHazard(elf)) return;
    elf.actionTick += 1;
    switch (elf.action) {
      case 'faller': return this.stepFaller(elf);
      case 'walker': return this.stepWalker(elf);
      case 'climber': return this.stepClimber(elf);
      case 'blocker': return this.stepBlocker(elf);
      case 'builder': return this.stepBuilder(elf);
      case 'basher': return this.stepBasher(elf);
      case 'miner': return this.stepMiner(elf);
      case 'digger': return this.stepDigger(elf);
      default: return this.stepWalker(elf);
    }
  }

  stepFaller(elf) {
    const speed = elf.isFloater && elf.fallDist >= 16 ? 1 : 3;
    for (let i = 0; i < speed; i++) {
      const ny = elf.y + 1;
      if (ny >= this.height) {
        this.killElf(elf, 'splat');
        return;
      }
      const c = this.cellAt(elf.x, ny);
      if (c === CELL.HAZARD) {
        elf.y = ny;
        this.killElf(elf, 'hazard');
        return;
      }
      if (isSolid(c)) {
        elf.y = ny;
        if (elf.fallDist > SAFE_FALL && !elf.isFloater) {
          this.killElf(elf, 'splat');
        } else {
          elf.action = 'walker';
          elf.fallDist = 0;
        }
        return;
      }
      elf.y = ny;
      elf.fallDist += 1;
    }
  }

  hasHeadroom(x, floorY, height = 6) {
    for (let dy = 1; dy <= height; dy++) {
      if (isSolid(this.cellAt(x, floorY - dy))) return false;
    }
    return true;
  }

  stepWalker(elf) {
    const { exit } = this.level;
    if (Math.abs(elf.x - exit.x) <= 6 && Math.abs(elf.y - exit.y) <= 8 && isSolid(this.cellAt(elf.x, elf.y))) {
      this.saveElf(elf);
      return;
    }

    if (!isSolid(this.cellAt(elf.x, elf.y))) {
      for (let d = 1; d <= MAX_STEP_DOWN; d++) {
        if (isSolid(this.cellAt(elf.x, elf.y + d))) {
          elf.y += d;
          break;
        }
      }
      if (!isSolid(this.cellAt(elf.x, elf.y))) {
        elf.action = 'faller';
        elf.fallDist = 0;
        return;
      }
    }

    if (this.turnOnBlockers(elf)) return;

    const nx = elf.x + elf.dir;
    if (nx < 1 || nx >= this.width - 1) {
      elf.dir = -elf.dir;
      return;
    }

    // Check step up 0..MAX_STEP_UP (s=0 means flat or stepping down).
    for (let s = 0; s <= MAX_STEP_UP; s++) {
      const fy = elf.y - s;
      if (s === 0) {
        if (this.cellAt(nx, fy - 1) === CELL.HAZARD || this.cellAt(nx, fy) === CELL.HAZARD) {
          elf.x = nx;
          this.killElf(elf, 'hazard');
          return;
        }
        if (isSolid(this.cellAt(nx, fy)) && this.hasHeadroom(nx, fy)) {
          elf.x = nx;
          return;
        }
        if (!isSolid(this.cellAt(nx, fy)) && !isSolid(this.cellAt(nx, fy - 1))) {
          for (let d = 1; d <= MAX_STEP_DOWN; d++) {
            const c = this.cellAt(nx, fy + d);
            if (c === CELL.HAZARD) {
              elf.x = nx;
              elf.y = fy + d;
              this.killElf(elf, 'hazard');
              return;
            }
            if (isSolid(c)) {
              elf.x = nx;
              elf.y = fy + d;
              return;
            }
          }
          elf.x = nx;
          elf.action = 'faller';
          elf.fallDist = 0;
          return;
        }
      } else if (isSolid(this.cellAt(nx, fy)) && this.hasHeadroom(nx, fy)) {
        elf.x = nx;
        elf.y = fy;
        return;
      }
    }

    // Blocked by wall > MAX_STEP_UP or low overhang.
    if (elf.isClimber && isSolid(this.cellAt(nx, elf.y - 1)) && !isSolid(this.cellAt(elf.x, elf.y - 8))) {
      elf.action = 'climber';
      elf.actionTick = 0;
      return;
    }
    elf.dir = -elf.dir;
  }

  stepClimber(elf) {
    const wallX = elf.x + elf.dir;
    if (elf.y <= 12 || isSolid(this.cellAt(elf.x, elf.y - 10))) {
      elf.dir = -elf.dir;
      elf.action = 'faller';
      elf.fallDist = 0;
      return;
    }
    if (!isSolid(this.cellAt(wallX, elf.y - 1))) {
      if (isSolid(this.cellAt(wallX, elf.y)) && this.hasHeadroom(wallX, elf.y)) {
        elf.x = wallX;
        elf.action = 'walker';
      } else {
        elf.dir = -elf.dir;
        elf.action = 'faller';
        elf.fallDist = 0;
      }
      return;
    }
    elf.y -= 1;
  }

  stepBlocker(elf) {
    if (!this.hasSolidInRect(elf.x - 3, elf.y, 7, 1)) {
      elf.action = 'faller';
      elf.fallDist = 0;
    }
  }

  stepBuilder(elf) {
    if (this.turnOnBlockers(elf)) return;
    if (!isSolid(this.cellAt(elf.x, elf.y))) {
      elf.action = 'faller';
      elf.fallDist = 0;
      return;
    }
    if (elf.actionTick % 6 !== 0) return;

    // Check immediate forward wall or low ceiling ahead before laying brick.
    const checkX = elf.dir === 1 ? elf.x + 1 : elf.x - 2;
    if (
      elf.x + elf.dir * 2 < 1 ||
      elf.x + elf.dir * 2 >= this.width - 1 ||
      elf.y < 12 ||
      this.hasSolidInRect(checkX, elf.y - 8, 2, 6)
    ) {
      elf.dir = -elf.dir;
      elf.action = 'walker';
      this.emit('shrug', { x: elf.x, y: elf.y });
      return;
    }

    const startX = elf.dir === 1 ? elf.x : elf.x - 6;
    const brickY = elf.y - 2;
    let minX = this.width;
    let maxX = -1;
    for (let y = brickY; y < brickY + 2; y++) {
      if (y < 0 || y >= this.height) continue;
      for (let x = startX; x < startX + 7; x++) {
        if (x < 0 || x >= this.width) continue;
        if (this.terrain[y * this.width + x] === CELL.EMPTY) {
          this.terrain[y * this.width + x] = CELL.BRIDGE;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (maxX >= minX) {
      this.terrainOps.push({
        type: 'bridgeBrick',
        x: minX,
        y: Math.max(0, brickY),
        w: maxX - minX + 1,
        h: 2,
        step: elf.bricksBuilt,
      });
    }
    elf.bricksBuilt += 1;
    this.emit('build', { x: elf.x, y: elf.y, left: BUILDER_BRICKS - elf.bricksBuilt });

    // Advance onto the new brick, stopping flush if the tip met a wall.
    const nextY = elf.y - 2;
    let stepped = false;
    for (const dx of [4, 2, 1]) {
      const candX = elf.x + elf.dir * dx;
      if (candX >= 1 && candX < this.width - 1 && isSolid(this.cellAt(candX, nextY)) && this.hasHeadroom(candX, nextY)) {
        elf.x = candX;
        elf.y = nextY;
        stepped = true;
        break;
      }
    }
    if (!stepped) {
      elf.dir = -elf.dir;
      elf.action = 'walker';
      this.emit('shrug', { x: elf.x, y: elf.y });
      return;
    }
    if (elf.bricksBuilt >= BUILDER_BRICKS) {
      elf.action = 'walker';
      this.emit('shrug', { x: elf.x, y: elf.y });
    }
  }

  stepBasher(elf) {
    if (this.turnOnBlockers(elf)) return;
    if (!isSolid(this.cellAt(elf.x, elf.y))) {
      elf.action = 'faller';
      elf.fallDist = 0;
      return;
    }
    if (elf.actionTick % 2 !== 0) return;

    const frontStart = elf.dir === 1 ? elf.x + 1 : elf.x - 4;
    if (this.hasSteelInRect(frontStart, elf.y - 10, 4, 10)) {
      elf.dir = -elf.dir;
      elf.action = 'walker';
      this.emit('clink', { x: elf.x, y: elf.y - 5 });
      return;
    }

    const carved = this.carveRect(frontStart, elf.y - 12, 4, 12);
    elf.x += elf.dir;
    if (!isSolid(this.cellAt(elf.x, elf.y))) {
      let stepped = false;
      for (let d = 1; d <= 3; d++) {
        if (isSolid(this.cellAt(elf.x, elf.y + d))) {
          elf.y += d;
          stepped = true;
          break;
        }
      }
      if (!stepped) {
        elf.action = 'faller';
        elf.fallDist = 0;
        return;
      }
    }

    const lookStart = elf.dir === 1 ? elf.x + 1 : elf.x - 6;
    if (!carved && !this.hasSolidInRect(lookStart, elf.y - 11, 6, 11)) {
      elf.emptyStrokes += 1;
      if (elf.emptyStrokes >= 4) elf.action = 'walker';
    } else {
      elf.emptyStrokes = 0;
    }
  }

  stepMiner(elf) {
    if (this.turnOnBlockers(elf)) return;
    if (!isSolid(this.cellAt(elf.x, elf.y))) {
      elf.action = 'faller';
      elf.fallDist = 0;
      return;
    }
    if (elf.actionTick % 4 !== 0) return;

    const carveX = elf.dir === 1 ? elf.x : elf.x - 5;
    if (this.hasSteelInRect(carveX, elf.y - 8, 6, 10)) {
      elf.dir = -elf.dir;
      elf.action = 'walker';
      this.emit('clink', { x: elf.x, y: elf.y - 4 });
      return;
    }

    this.carveRect(carveX, elf.y - 10, 6, 11);
    const nx = elf.x + elf.dir * 2;
    if (nx < 1 || nx >= this.width - 1) {
      elf.dir = -elf.dir;
      elf.action = 'walker';
      return;
    }

    elf.x = nx;
    const nextFloor = this.cellAt(nx, elf.y + 1);
    if (nextFloor === CELL.HAZARD) {
      elf.y += 1;
      this.killElf(elf, 'hazard');
      return;
    }
    if (isSolid(nextFloor)) {
      elf.y += 1;
    } else if (isSolid(this.cellAt(nx, elf.y + 2))) {
      elf.y += 2;
    } else {
      elf.action = 'faller';
      elf.fallDist = 0;
    }
  }

  stepDigger(elf) {
    if (!this.hasSolidInRect(elf.x - 5, elf.y, 11, 1)) {
      elf.action = 'faller';
      elf.fallDist = 0;
      return;
    }
    if (elf.actionTick % 4 !== 0) return;

    if (this.hasSteelInRect(elf.x - 2, elf.y, 5, 1)) {
      elf.action = 'walker';
      this.emit('clink', { x: elf.x, y: elf.y });
      return;
    }

    this.carveRect(elf.x - 5, elf.y - 1, 11, 2);
    if (this.hasSolidInRect(elf.x - 3, elf.y + 1, 7, 1)) {
      elf.y += 1;
      if (this.cellAt(elf.x, elf.y) === CELL.HAZARD) this.killElf(elf, 'hazard');
    } else {
      elf.action = 'faller';
      elf.fallDist = 0;
    }
  }

  summary() {
    const timeLeftSec = Math.ceil(this.timeLeftTicks / TICK_HZ);
    const { score, stars } = this.status === 'won'
      ? computeScore(this.level, this.saved, timeLeftSec, this.skills)
      : { score: 0, stars: 0 };
    return {
      levelId: this.level.id,
      status: this.status,
      spawned: this.spawned,
      out: this.elves.length,
      saved: this.saved,
      lost: this.lost,
      total: this.level.total,
      required: this.level.required,
      timeLeftSec,
      releaseRate: this.releaseRate,
      skills: { ...this.skills },
      score,
      stars,
    };
  }
}
