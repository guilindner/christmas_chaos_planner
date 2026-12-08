import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './Modal.jsx';
import { useStore, act, userById } from '../net.js';
import { LEMMINGS_SKILLS, MINIGAME_ID } from '../../../shared/constants.js';
import { FIELD, LEMMINGS_LEVELS, levelById } from '../../../shared/lemmings/levels.js';
import { LemmingsGame, TICK_HZ } from '../../../shared/lemmings/engine.js';
import { createLevelRenderer } from '../lemmings/render.js';
import { buildScoreBoard, loadLocalScores, saveLocalScore } from '../lemmings/storage.js';
import { audio } from '../audio.js';

const SKILL_META = {
  climber: { label: 'Climber', icon: '🧗', key: '1', hint: 'Scales vertical walls' },
  floater: { label: 'Floater', icon: '☂️', key: '2', hint: 'Survives long drops' },
  bomber: { label: 'Bomber', icon: '💣', key: '3', hint: '5s countdown crater' },
  blocker: { label: 'Blocker', icon: '🛑', key: '4', hint: 'Turns other elves around' },
  builder: { label: 'Builder', icon: '🪜', key: '5', hint: 'Builds a 12-step candy bridge' },
  basher: { label: 'Basher', icon: '🪓', key: '6', hint: 'Tunnels horizontally' },
  miner: { label: 'Miner', icon: '⛏️', key: '7', hint: 'Tunnels diagonally downward' },
  digger: { label: 'Digger', icon: '⬇️', key: '8', hint: 'Digs straight down' },
};

function firstAvailableSkill(skills) {
  return LEMMINGS_SKILLS.find(s => (skills[s] ?? 0) > 0) ?? 'digger';
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function elfLabel(elf) {
  if (!elf) return 'Click an elf to assign a skill';
  const traits = [];
  if (elf.isClimber) traits.push('Climber');
  if (elf.isFloater) traits.push('Floater');
  const name = elf.action[0].toUpperCase() + elf.action.slice(1);
  return traits.length ? `#${elf.id} ${name} (${traits.join(', ')})` : `#${elf.id} ${name}`;
}

export function ArcadeModal() {
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const prefs = useStore(s => s.prefs);
  const grinch = !!data?.settings?.grinch;
  const meUser = userById(data, me);

  const [tab, setTab] = useState('play');
  const [levelId, setLevelId] = useState(LEMMINGS_LEVELS[0].id);
  const [runKey, setRunKey] = useState(0);
  const [selectedSkill, setSelectedSkill] = useState(() => firstAvailableSkill(LEMMINGS_LEVELS[0].skills));
  const [paused, setPaused] = useState(false);
  const [fastForward, setFastForward] = useState(false);
  const [nukeArmed, setNukeArmed] = useState(false);
  const [hovered, setHovered] = useState(null);
  const [localScores, setLocalScores] = useState(() => loadLocalScores());
  const [winBanner, setWinBanner] = useState(null);
  const [serverSyncSupported, setServerSyncSupported] = useState(true);

  const level = useMemo(() => levelById(levelId) ?? LEMMINGS_LEVELS[0], [levelId]);
  const [hud, setHud] = useState(() => new LemmingsGame(level).summary());

  const canvasRef = useRef(null);
  const gameRef = useRef(null);
  const rendererRef = useRef(null);
  const hoveredIdRef = useRef(null);
  const skillRef = useRef(selectedSkill);
  const pausedRef = useRef(paused);
  const fastRef = useRef(fastForward);
  const soundRef = useRef(!!prefs.sound);
  const motionRef = useRef(!!prefs.reduceMotion);
  const submittedRunRef = useRef(false);

  skillRef.current = selectedSkill;
  pausedRef.current = paused;
  fastRef.current = fastForward;
  soundRef.current = !!prefs.sound;
  motionRef.current = !!prefs.reduceMotion;

  const board = useMemo(
    () => buildScoreBoard(data?.minigameScores, localScores, meUser),
    [data?.minigameScores, localScores, meUser],
  );

  const startLevel = useCallback((id) => {
    const next = levelById(id) ?? LEMMINGS_LEVELS[0];
    setLevelId(next.id);
    setSelectedSkill(firstAvailableSkill(next.skills));
    setPaused(false);
    setFastForward(false);
    setNukeArmed(false);
    setHovered(null);
    setWinBanner(null);
    setRunKey(k => k + 1);
    setTab('play');
  }, []);

  // Initialize game & renderer whenever level or restart changes.
  useEffect(() => {
    const g = new LemmingsGame(level);
    gameRef.current = g;
    rendererRef.current = createLevelRenderer(level, grinch);
    hoveredIdRef.current = null;
    submittedRunRef.current = false;
    setHud(g.summary());
    setWinBanner(null);
    setNukeArmed(false);
  }, [level, runKey, grinch]);

  // Auto-disarm Nuke confirmation after 3 seconds.
  useEffect(() => {
    if (!nukeArmed) return;
    const t = setTimeout(() => setNukeArmed(false), 3000);
    return () => clearTimeout(t);
  }, [nukeArmed]);

  // Handle winning a level: localStorage + server action with graceful fallback.
  const recordWin = useCallback((summary) => {
    if (submittedRunRef.current) return;
    submittedRunRef.current = true;
    const { map, improved } = saveLocalScore(summary.levelId, {
      score: summary.score,
      saved: summary.saved,
      total: summary.total,
      timeLeft: summary.timeLeftSec,
      stars: summary.stars,
    });
    setLocalScores({ ...map });
    setWinBanner({
      score: summary.score,
      stars: summary.stars,
      improved,
      isHouseRecord: false,
      serverSynced: null,
    });

    act('minigame.score', {
      game: MINIGAME_ID,
      levelId: summary.levelId,
      saved: summary.saved,
      timeLeft: summary.timeLeftSec,
      stars: summary.stars,
      score: summary.score,
    }, { quiet: true })
      .then(res => {
        setServerSyncSupported(true);
        setWinBanner(prev => prev ? {
          ...prev,
          isHouseRecord: !!res?.isHouseRecord,
          improved: !!(res?.improved ?? prev.improved),
          serverSynced: true,
        } : prev);
      })
      .catch(() => {
        setServerSyncSupported(false);
        setWinBanner(prev => prev ? { ...prev, serverSynced: false } : prev);
      });
  }, []);

  // Main 60fps render + fixed 20Hz simulation loop.
  useEffect(() => {
    if (tab !== 'play') return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const stepMs = 1000 / TICK_HZ;

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dtMs = Math.min(100, now - last);
      last = now;
      const g = gameRef.current;
      const r = rendererRef.current;
      const canvas = canvasRef.current;
      if (!g || !r || !canvas) return;

      const allEvents = [];
      if (!pausedRef.current && g.status === 'playing') {
        acc += dtMs * (fastRef.current ? 2 : 1);
        let steps = 0;
        while (acc >= stepMs && steps < 6 && g.status === 'playing') {
          g.step();
          acc -= stepMs;
          steps += 1;
        }
        allEvents.push(...g.consumeEvents());
        if (steps > 0) {
          const s = g.summary();
          setHud(s);
          if (s.status === 'won') recordWin(s);
        }
      } else {
        allEvents.push(...g.consumeEvents());
      }

      if (soundRef.current && allEvents.length) {
        for (const ev of allEvents) {
          if (ev.type === 'saved') audio.lemmingSaved();
          else if (ev.type === 'splat' || ev.type === 'hazard') audio.lemmingSplat();
          else if (ev.type === 'boom') audio.lemmingPop();
          else if (ev.type === 'clink') audio.lemmingClink();
          else if (ev.type === 'win') audio.lemmingWin();
          else if (ev.type === 'lose') audio.lemmingLose();
        }
      }

      const ctx = canvas.getContext('2d');
      r.render(ctx, g, {
        timeSec: now / 1000,
        dt: dtMs / 1000,
        hoveredElfId: hoveredIdRef.current,
        reduceMotion: motionRef.current,
        events: allEvents,
      });
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [tab, level, runKey, grinch, recordWin]);

  const changeRate = useCallback((delta) => {
    const g = gameRef.current;
    if (!g) return;
    g.setReleaseRate(g.releaseRate + delta);
    setHud(g.summary());
  }, []);

  // Keyboard hotkeys while playing.
  useEffect(() => {
    if (tab !== 'play') return;
    const onKey = (e) => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      const k = e.key.toLowerCase();
      const idx = ['1', '2', '3', '4', '5', '6', '7', '8'].indexOf(k);
      if (idx !== -1) {
        e.preventDefault();
        setSelectedSkill(LEMMINGS_SKILLS[idx]);
      } else if (k === ' ' || k === 'p') {
        e.preventDefault();
        setPaused(p => !p);
      } else if (k === 'f') {
        e.preventDefault();
        setFastForward(f => !f);
      } else if (k === 'r') {
        e.preventDefault();
        setRunKey(n => n + 1);
        setPaused(false);
      } else if (k === '[') {
        e.preventDefault();
        changeRate(-5);
      } else if (k === ']') {
        e.preventDefault();
        changeRate(5);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, changeRate]);

  const toField = (clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) * FIELD.width) / rect.width,
      y: ((clientY - rect.top) * FIELD.height) / rect.height,
    };
  };

  const onCanvasMove = (e) => {
    const pt = toField(e.clientX, e.clientY);
    const g = gameRef.current;
    if (!pt || !g) return;
    const elf = g.findElfAt(pt.x, pt.y, 18, skillRef.current);
    hoveredIdRef.current = elf?.id ?? null;
    setHovered(elf ? { id: elf.id, label: elfLabel(elf), canAssign: g.canAssignSkill(elf, skillRef.current) } : null);
  };

  const onCanvasDown = (e) => {
    const pt = toField(e.clientX, e.clientY);
    const g = gameRef.current;
    if (!pt || !g || g.status !== 'playing') return;
    const rad = e.pointerType === 'touch' ? 24 : 18;
    const elf = g.findElfAt(pt.x, pt.y, rad, skillRef.current);
    if (!elf) return;
    if (g.assignSkill(elf.id, skillRef.current)) {
      if (soundRef.current) audio.lemmingSkill();
      setHud(g.summary());
    }
  };

  const onNuke = () => {
    const g = gameRef.current;
    if (!g || g.status !== 'playing' || g.nuked) return;
    if (!nukeArmed) {
      setNukeArmed(true);
      return;
    }
    setNukeArmed(false);
    g.nuke();
    setHud(g.summary());
  };

  const nextLevel = LEMMINGS_LEVELS.find(l => l.index === level.index + 1) ?? null;
  const quotaMet = hud.saved >= hud.required;

  return (
    <Modal
      title="Elf Lemmings"
      icon="🕹️"
      wide
      tabs={[
        ['play', '🎮 Play'],
        ['levels', `🗺️ Levels (${LEMMINGS_LEVELS.length})`],
        ['board', '🏆 House Records'],
      ]}
      tab={tab}
      onTab={setTab}
    >
      {tab === 'play' && (
        <div className="lemmings-wrap">
          <div className="lemmings-topbar">
            <div className="lemmings-title-group">
              <select
                aria-label="Select level"
                value={level.id}
                onChange={e => startLevel(e.target.value)}
                className="lemmings-select"
              >
                {LEMMINGS_LEVELS.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.index}. {l.name}
                  </option>
                ))}
              </select>
              <span className="lemmings-stat-pill">OUT <strong>{hud.out}</strong></span>
              <span className={`lemmings-stat-pill ${quotaMet ? 'ok' : ''}`}>
                IN <strong>{hud.saved}/{hud.required}</strong> {quotaMet ? '✓' : ''}
              </span>
              <span className={`lemmings-stat-pill ${hud.timeLeftSec <= 15 ? 'warn' : ''}`}>
                TIME <strong>{formatClock(hud.timeLeftSec)}</strong>
              </span>
            </div>

            <div className="lemmings-controls">
              <button className={`btn small ${paused ? 'on' : ''}`} onClick={() => setPaused(p => !p)} title="Pause (Space / P)">
                {paused ? '▶ Resume' : '⏸ Pause'}
              </button>
              <button className={`btn small ${fastForward ? 'on' : ''}`} onClick={() => setFastForward(f => !f)} title="Fast forward 2x (F)">
                ⏩ 2×
              </button>
              <button className="btn small" onClick={() => startLevel(level.id)} title="Restart level (R)">
                ↺ Restart
              </button>
              <button
                className={`btn small ${nukeArmed ? 'primary' : 'danger'}`}
                onClick={onNuke}
                disabled={hud.status !== 'playing'}
                title="Scuttle remaining elves (click twice)"
              >
                💣 {nukeArmed ? 'Confirm?' : 'Nuke'}
              </button>
            </div>
          </div>

          <div className="lemmings-stage">
            <canvas
              ref={canvasRef}
              width={FIELD.width}
              height={FIELD.height}
              className={`lemmings-canvas ${hovered?.canAssign ? 'can-target' : ''}`}
              aria-label={`Elf Lemmings level ${level.name}`}
              onPointerMove={onCanvasMove}
              onPointerLeave={() => { hoveredIdRef.current = null; setHovered(null); }}
              onPointerDown={onCanvasDown}
            />

            {paused && hud.status === 'playing' && (
              <div className="lemmings-overlay">
                <div className="lemmings-banner">
                  <h3>Paused</h3>
                  <p className="muted small">{level.tip}</p>
                  <button className="btn primary" onClick={() => setPaused(false)}>Resume ▶</button>
                </div>
              </div>
            )}

            {hud.status !== 'playing' && (
              <div className="lemmings-overlay">
                <div className={`lemmings-banner ${hud.status}`}>
                  <div className="lemmings-stars" aria-label={`${hud.stars} stars`}>
                    {hud.status === 'won' ? '⭐'.repeat(hud.stars) + '☆'.repeat(3 - hud.stars) : '❄️'}
                  </div>
                  <h3>{hud.status === 'won' ? 'Elves Rescued!' : 'Too Many Elves Lost'}</h3>
                  <p>
                    Saved <strong>{hud.saved}</strong> of {hud.total} elves (needed {hud.required}).
                    {hud.status === 'won' && <> Score: <strong>{hud.score.toLocaleString()}</strong> pts</>}
                  </p>
                  {winBanner && (
                    <p className="small muted">
                      {winBanner.isHouseRecord
                        ? '🏆 New House Record announced in chat!'
                        : winBanner.improved
                          ? '✨ New personal best saved!'
                          : 'Cleared! Replay for a higher score or more stars.'}
                      {winBanner.serverSynced === false && ' (Saved locally)'}
                    </p>
                  )}
                  <div className="row wrap center">
                    <button className="btn" onClick={() => startLevel(level.id)}>↺ Replay</button>
                    {hud.status === 'won' && nextLevel && (
                      <button className="btn primary" onClick={() => startLevel(nextLevel.id)}>
                        Next: {nextLevel.name} →
                      </button>
                    )}
                    <button className="btn" onClick={() => setTab('board')}>🏆 Records</button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lemmings-meta">
            <span className="lemmings-hover">{hovered ? hovered.label : level.tip}</span>
            <span className="muted small">Hotkeys: 1–8 skills · Space pause · F 2× · R restart</span>
          </div>

          <div className="lemmings-toolbar">
            <div className="lemmings-rr" title="Release rate ([ / ])">
              <span className="rr-label">RATE</span>
              <div className="row">
                <button className="btn tiny" onClick={() => changeRate(-5)} disabled={hud.releaseRate <= level.minReleaseRate}>−</button>
                <strong>{hud.releaseRate}</strong>
                <button className="btn tiny" onClick={() => changeRate(5)} disabled={hud.releaseRate >= 99}>+</button>
              </div>
            </div>

            <div className="lemmings-skills" role="radiogroup" aria-label="Elf skills">
              {LEMMINGS_SKILLS.map(skill => {
                const m = SKILL_META[skill];
                const count = hud.skills[skill] ?? 0;
                const active = selectedSkill === skill;
                return (
                  <button
                    key={skill}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`skill-btn ${active ? 'active' : ''}`}
                    disabled={count <= 0}
                    onClick={() => setSelectedSkill(skill)}
                    title={`${m.label} (${m.key}): ${m.hint}`}
                  >
                    <span className="skill-key">{m.key}</span>
                    <span className="skill-icon" aria-hidden="true">{m.icon}</span>
                    <span className="skill-name">{m.label}</span>
                    <span className="skill-count">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'levels' && (
        <div className="lemmings-levels">
          {board.orderedLevels.map(({ level: l, record, mine }) => (
            <div key={l.id} className={`lemmings-level-card ${l.id === level.id ? 'current' : ''}`}>
              <div className="row between">
                <strong>{l.index}. {l.name}</strong>
                <span className="lemmings-stars small">
                  {mine ? '⭐'.repeat(mine.stars) + '☆'.repeat(3 - mine.stars) : 'Unbeaten'}
                </span>
              </div>
              <p className="small muted">{l.subtitle}</p>
              <div className="row between small">
                <span>Save {l.required}/{l.total} · {formatClock(l.timeSec)}</span>
                <span>{mine ? `You: ${mine.score.toLocaleString()}` : 'No score yet'}</span>
              </div>
              <div className="row between small muted">
                <span>{record ? `🏆 ${record.userName}: ${record.score.toLocaleString()}` : 'No house record yet'}</span>
                <button className="btn small primary" onClick={() => startLevel(l.id)}>Play</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'board' && (
        <div className="lemmings-board">
          {!serverSyncSupported && (
            <p className="pill warn">Showing local scores alongside server records (this server endpoint did not accept score sync).</p>
          )}
          <div className="lemmings-board-grid">
            <section className="card">
              <h3>🏠 Overall House Leaderboard</h3>
              {!board.leaderboard.length ? (
                <p className="muted small">Nobody has rescued a level yet — be the first to set a House Record!</p>
              ) : (
                <table className="viz-table">
                  <thead>
                    <tr>
                      <th>Player</th>
                      <th>Cleared</th>
                      <th>Stars</th>
                      <th>Total Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.leaderboard.map((p, i) => (
                      <tr key={p.userId}>
                        <td>{i === 0 ? '👑 ' : ''}{p.userName}</td>
                        <td>{p.cleared}/{LEMMINGS_LEVELS.length}</td>
                        <td>{p.stars} ⭐</td>
                        <td><strong>{p.totalScore.toLocaleString()}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="card">
              <h3>🗺️ Level Records</h3>
              <table className="viz-table">
                <thead>
                  <tr>
                    <th>Level</th>
                    <th>Holder</th>
                    <th>Saved</th>
                    <th>Best</th>
                  </tr>
                </thead>
                <tbody>
                  {board.orderedLevels.map(({ level: l, record }) => (
                    <tr key={l.id}>
                      <td>{l.index}. {l.name}</td>
                      <td>{record ? record.userName : '—'}</td>
                      <td>{record ? `${record.saved}/${record.total}` : '—'}</td>
                      <td>{record ? record.score.toLocaleString() : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </div>
      )}
    </Modal>
  );
}
