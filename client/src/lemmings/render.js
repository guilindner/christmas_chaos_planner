// Canvas 2D renderer for Elf Lemmings: festive textured terrain, incremental carving,
// animated sprites, chimney hatch, sleigh exit, cocoa steam, and particle effects.
import { FIELD, CELL } from '../../../shared/lemmings/levels.js';

const SNOWFLAKES = Array.from({ length: 48 }, (_, i) => ({
  x: (i * 89.7) % FIELD.width,
  y: (i * 47.3) % FIELD.height,
  r: 1 + (i % 2),
  vy: 14 + (i % 4) * 5,
  vx: ((i % 3) - 1) * 4,
}));

const STARS = Array.from({ length: 40 }, (_, i) => ({
  x: Math.round(((i * 137.5) % (FIELD.width - 20)) + 10),
  y: Math.round(((i * 59.3) % 160) + 12),
  phase: i * 0.9,
}));

function drawShapeTexture(ctx, s, grinch) {
  const { x, y, w, h, material } = s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (material === 'steel') {
    ctx.fillStyle = grinch ? '#1b241b' : '#334155';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = grinch ? '#2e4a2e' : '#475569';
    ctx.lineWidth = 1;
    for (let px = x; px < x + w; px += 16) {
      for (let py = y; py < y + h; py += 16) {
        ctx.strokeRect(px + 0.5, py + 0.5, 15, 15);
        ctx.fillStyle = grinch ? '#39ff14' : '#94a3b8';
        ctx.fillRect(px + 2, py + 2, 2, 2);
        ctx.fillRect(px + 12, py + 12, 2, 2);
      }
    }
  } else if (material === 'cocoa') {
    ctx.fillStyle = grinch ? '#145a32' : '#4a2511';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = grinch ? '#39ff14' : '#7a3e1d';
    ctx.fillRect(x, y, w, 5);
  } else if (material === 'gingerbread') {
    ctx.fillStyle = grinch ? '#2c3322' : '#8d4c23';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = grinch ? '#1f2618' : '#703816';
    for (let py = y; py < y + h; py += 10) {
      ctx.fillRect(x, py, w, 1);
      const off = ((py / 10) % 2) * 8;
      for (let px = x + off; px < x + w; px += 16) ctx.fillRect(px, py, 1, 10);
    }
    ctx.fillStyle = grinch ? '#39ff14' : '#fff7eb';
    ctx.fillRect(x, y, w, 4);
    for (let px = x + 6; px < x + w - 4; px += 14) {
      ctx.fillStyle = grinch ? '#7dff5a' : (px % 28 === 6 ? '#e74c3c' : '#2ecc71');
      ctx.fillRect(px, y + 6, 3, 3);
    }
  } else if (material === 'peppermint') {
    ctx.fillStyle = grinch ? '#1c281c' : '#fef2f2';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = grinch ? '#39ff14' : '#dc2626';
    for (let d = -h; d < w + h; d += 14) {
      ctx.beginPath();
      ctx.moveTo(x + d, y);
      ctx.lineTo(x + d + 6, y);
      ctx.lineTo(x + d - h + 6, y + h);
      ctx.lineTo(x + d - h, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = grinch ? '#a6ff8c' : '#ffffff';
    ctx.fillRect(x, y, w, 3);
  } else if (material === 'wood') {
    ctx.fillStyle = grinch ? '#262d24' : '#6b4226';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = grinch ? '#1b2119' : '#4f2f18';
    for (let py = y + 6; py < y + h; py += 8) ctx.fillRect(x, py, w, 1);
    ctx.fillStyle = grinch ? '#39ff14' : '#b7950b';
    for (let px = x + 4; px < x + w; px += 20) ctx.fillRect(px, y + 2, 2, 2);
  } else {
    // snow terrain
    ctx.fillStyle = grinch ? '#1f3622' : '#4a6b82';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = grinch ? '#2b4a2f' : '#60869e';
    for (let py = y + 8; py < y + h; py += 12) {
      for (let px = x + ((py % 24) ? 6 : 0); px < x + w; px += 18) ctx.fillRect(px, py, 8, 2);
    }
    ctx.fillStyle = grinch ? '#39ff14' : '#f1f8ff';
    ctx.fillRect(x, y, w, 5);
    ctx.fillStyle = grinch ? '#27ae60' : '#cde4f5';
    ctx.fillRect(x, y + 5, w, 2);
  }
  ctx.restore();
}

export function createLevelRenderer(level, grinch) {
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = FIELD.width;
  terrainCanvas.height = FIELD.height;
  const tctx = terrainCanvas.getContext('2d', { willReadFrequently: true });

  for (const s of level.shapes) drawShapeTexture(tctx, s, grinch);

  const particles = [];

  function spawnParticles(type, x, y) {
    const count = type === 'boom' ? 20 : type === 'saved' ? 10 : 8;
    const cols = grinch
      ? ['#39ff14', '#2ecc40', '#ffffff', '#b7ff9e']
      : type === 'hazard'
        ? ['#7a3e1d', '#d99b66', '#fff8e7']
        : type === 'clink'
          ? ['#fde047', '#ffffff', '#94a3b8']
          : ['#e74c3c', '#2ecc71', '#f1c40f', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 25 + Math.random() * 75;
      particles.push({
        x,
        y: y - 4,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color: cols[i % cols.length],
        size: type === 'boom' ? 3 : 2,
      });
    }
  }

  function syncTerrain(game) {
    const ops = game.consumeTerrainOps();
    for (const op of ops) {
      if (op.type === 'erasePatch' && op.w > 0 && op.h > 0) {
        const img = tctx.getImageData(op.x, op.y, op.w, op.h);
        const d = img.data;
        for (let py = 0; py < op.h; py++) {
          const maskRow = (op.y + py) * FIELD.width;
          const imgRow = py * op.w;
          for (let px = 0; px < op.w; px++) {
            if (game.terrain[maskRow + op.x + px] === CELL.EMPTY) {
              d[(imgRow + px) * 4 + 3] = 0;
            }
          }
        }
        tctx.putImageData(img, op.x, op.y);
      } else if (op.type === 'bridgeBrick') {
        tctx.fillStyle = grinch
          ? (op.step % 2 ? '#39ff14' : '#145a32')
          : (op.step % 2 ? '#e74c3c' : '#ffffff');
        tctx.fillRect(op.x, op.y, op.w, op.h);
      }
    }
  }

  function drawHatch(ctx, spawn, spawningOpen, t) {
    const x = spawn.x, y = spawn.y - 16;
    ctx.fillStyle = grinch ? '#1b2a1b' : '#7b241c';
    ctx.fillRect(x - 16, y - 10, 32, 12);
    ctx.strokeStyle = grinch ? '#39ff14' : '#f1c40f';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 16, y - 10, 32, 12);
    // trapdoor flaps
    const ang = spawningOpen ? 0.65 : 0;
    ctx.fillStyle = grinch ? '#2ecc40' : '#d4ac0d';
    ctx.save();
    ctx.translate(x - 14, y + 2);
    ctx.rotate(ang);
    ctx.fillRect(0, 0, 14, 3);
    ctx.restore();
    ctx.save();
    ctx.translate(x + 14, y + 2);
    ctx.rotate(-ang);
    ctx.fillRect(-14, 0, 14, 3);
    ctx.restore();
    // snow cap
    ctx.fillStyle = grinch ? '#39ff14' : '#ffffff';
    ctx.fillRect(x - 18, y - 13, 36, 4);
    if (spawningOpen && Math.sin(t * 10) > 0) {
      ctx.fillStyle = grinch ? 'rgba(57,255,20,0.22)' : 'rgba(255,215,0,0.2)';
      ctx.fillRect(x - 10, y + 2, 20, 14);
    }
  }

  function drawExit(ctx, exit, t) {
    const x = exit.x, y = exit.y;
    // glowing doorway frame
    const glow = ctx.createRadialGradient(x, y - 12, 2, x, y - 12, 28);
    glow.addColorStop(0, grinch ? 'rgba(57,255,20,0.45)' : 'rgba(255,214,10,0.45)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 28, y - 40, 56, 42);

    ctx.fillStyle = grinch ? '#145a32' : '#7b241c';
    ctx.fillRect(x - 14, y - 26, 28, 26);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(x - 9, y - 20, 18, 20, [9, 9, 0, 0]);
    ctx.fill();
    // warm interior portal shimmer
    ctx.fillStyle = grinch
      ? `rgba(57,255,20,${0.4 + 0.25 * Math.sin(t * 5)})`
      : `rgba(255,210,80,${0.45 + 0.25 * Math.sin(t * 5)})`;
    ctx.beginPath();
    ctx.roundRect(x - 7, y - 18, 14, 18, [7, 7, 0, 0]);
    ctx.fill();
    // candy-cane roof & star
    ctx.fillStyle = grinch ? '#39ff14' : '#e74c3c';
    ctx.fillRect(x - 17, y - 30, 34, 5);
    ctx.fillStyle = '#ffffff';
    for (let px = x - 14; px < x + 15; px += 8) ctx.fillRect(px, y - 30, 4, 5);
    ctx.fillStyle = grinch ? '#39ff14' : '#fde047';
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('★', x, y - 34);
  }

  function drawElf(ctx, elf, t, hovered) {
    const x = Math.round(elf.x);
    const y = Math.round(elf.y);
    const stride = elf.action === 'walker' ? Math.sin(t * 14 + elf.id) : 0;

    // Floater umbrella above head
    if (elf.action === 'faller' && elf.isFloater && elf.fallDist >= 16) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y - 10);
      ctx.lineTo(x, y - 20);
      ctx.stroke();
      ctx.fillStyle = grinch ? '#39ff14' : '#e74c3c';
      ctx.beginPath();
      ctx.arc(x, y - 20, 8, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 3, y - 27, 6, 3);
    }

    // Body / tunic
    const suit = grinch
      ? '#39ff14'
      : elf.action === 'blocker'
        ? '#f59e0b'
        : elf.isClimber || elf.isFloater
          ? '#2563eb'
          : '#16a34a';
    ctx.fillStyle = suit;
    ctx.fillRect(x - 3, y - 7, 6, 5);

    // Legs
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - 2 + Math.round(stride), y - 2, 2, 2);
    ctx.fillRect(x + 1 - Math.round(stride), y - 2, 2, 2);

    // Head
    ctx.fillStyle = grinch ? '#a7f3d0' : '#fed7aa';
    ctx.fillRect(x - 2, y - 11, 4, 4);

    // Santa/Elf cap
    ctx.fillStyle = grinch ? '#145a32' : '#dc2626';
    ctx.fillRect(x - 3, y - 13, 6, 2);
    ctx.fillRect(x + (elf.dir === 1 ? -3 : 0), y - 15, 3, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + (elf.dir === 1 ? -4 : 3), y - 14, 2, 2);

    // Action props
    if (elf.action === 'blocker') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 6, y - 9, 2, 7);
      ctx.fillRect(x + 4, y - 9, 2, 7);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x - 7, y - 11, 4, 3);
      ctx.fillRect(x + 3, y - 11, 4, 3);
    } else if (elf.action === 'builder') {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(x + (elf.dir === 1 ? -5 : 3), y - 8, 3, 4);
    } else if (elf.action === 'basher' || elf.action === 'miner' || elf.action === 'digger') {
      const swing = Math.sin(t * 18) > 0 ? 1 : -1;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x + elf.dir * 3, y - 7 + swing * 2, 3, 2);
    }

    // Bomber countdown digit
    if (elf.bomberTicks != null) {
      const sec = Math.max(1, Math.ceil(elf.bomberTicks / 20));
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(sec), x, y - 17);
    }

    // Hover targeting reticle
    if (hovered) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 7, y - 16, 14, 18);
    }
  }

  function render(ctx, game, { timeSec, dt, hoveredElfId, reduceMotion, events }) {
    syncTerrain(game);
    for (const ev of (events ?? game.consumeEvents())) {
      if (['spawn', 'saved', 'splat', 'boom', 'clink', 'hazard'].includes(ev.type)) {
        spawnParticles(ev.type, ev.x ?? game.level.spawn.x, ev.y ?? game.level.spawn.y);
      }
    }

    // Sky backdrop
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    if (grinch) {
      sky.addColorStop(0, '#071009');
      sky.addColorStop(1, '#132416');
    } else {
      sky.addColorStop(0, '#091529');
      sky.addColorStop(1, '#1a3252');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    // Stars
    for (const st of STARS) {
      const a = reduceMotion ? 0.6 : 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 2.5 + st.phase));
      ctx.fillStyle = grinch ? `rgba(125,255,90,${a})` : `rgba(255,250,220,${a})`;
      ctx.fillRect(st.x, st.y, 2, 2);
    }

    // Falling background snow
    ctx.fillStyle = grinch ? 'rgba(130,255,110,0.45)' : 'rgba(255,255,255,0.55)';
    for (const fl of SNOWFLAKES) {
      const fx = reduceMotion ? fl.x : (fl.x + timeSec * fl.vx + FIELD.width) % FIELD.width;
      const fy = reduceMotion ? fl.y : (fl.y + timeSec * fl.vy) % FIELD.height;
      ctx.fillRect(Math.round(fx), Math.round(fy), fl.r, fl.r);
    }

    // Terrain canvas
    ctx.drawImage(terrainCanvas, 0, 0);

    // Animated cocoa steam & bubbles over HAZARD zones
    for (const s of game.level.shapes) {
      if (s.cell !== CELL.HAZARD) continue;
      for (let bx = s.x + 12; bx < s.x + s.w - 8; bx += 20) {
        const ph = reduceMotion ? 0.3 : (timeSec * 0.9 + bx * 0.07) % 1;
        ctx.fillStyle = grinch
          ? `rgba(57,255,20,${0.6 * (1 - ph)})`
          : `rgba(255,245,230,${0.5 * (1 - ph)})`;
        ctx.beginPath();
        ctx.arc(bx + Math.sin(timeSec * 3 + bx) * 2, s.y - ph * 14, 2 + ph * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawHatch(ctx, game.level.spawn, game.spawned < game.level.total && !game.nuked, timeSec);
    drawExit(ctx, game.level.exit, timeSec);

    // Active elves
    for (const elf of game.elves) {
      drawElf(ctx, elf, timeSec, elf.id === hoveredElfId);
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  return { render };
}
