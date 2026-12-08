// Client-side localStorage persistence & merge helper for Elf Lemmings scores.
// Guarantees smooth operation both on the Node SQLite backend and any Workers deployment
// that has not yet added the `minigame.score` backend action.
import { LEMMINGS_LEVELS } from '../../../shared/lemmings/levels.js';
import { MINIGAME_ID } from '../../../shared/constants.js';

const STORAGE_KEY = 'ccp.lemmings.v1';

export function loadLocalScores() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function saveLocalScore(levelId, entry) {
  const map = loadLocalScores();
  const prev = map[levelId];
  const better = !prev || entry.score > prev.score || (entry.score === prev.score && entry.stars > prev.stars);
  if (!better) return { map, improved: false };
  map[levelId] = {
    levelId,
    score: entry.score,
    saved: entry.saved,
    total: entry.total,
    timeLeft: entry.timeLeft,
    stars: entry.stars,
    at: Date.now(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore quota errors */
  }
  return { map, improved: true };
}

/** Merge server snapshot scores with local scores for unified display. */
export function buildScoreBoard(serverScores, localScores, meUser) {
  const byKey = new Map();
  for (const r of serverScores ?? []) {
    if (r.game && r.game !== MINIGAME_ID) continue;
    const key = `${r.levelId}:${r.userId}`;
    const prev = byKey.get(key);
    if (!prev || r.score > prev.score) byKey.set(key, r);
  }

  if (meUser) {
    for (const [levelId, loc] of Object.entries(localScores ?? {})) {
      if (!loc || typeof loc.score !== 'number') continue;
      const key = `${levelId}:${meUser.id}`;
      const prev = byKey.get(key);
      if (!prev || loc.score > prev.score) {
        byKey.set(key, {
          game: MINIGAME_ID,
          levelId,
          userId: meUser.id,
          userName: meUser.name,
          score: loc.score,
          saved: loc.saved,
          total: loc.total,
          timeLeft: loc.timeLeft,
          stars: loc.stars ?? 1,
          at: loc.at ?? Date.now(),
          localOnly: !prev,
        });
      }
    }
  }

  const all = [...byKey.values()];
  const houseRecordByLevel = {};
  const myBestByLevel = {};
  const players = new Map();

  for (const r of all) {
    const curRec = houseRecordByLevel[r.levelId];
    if (!curRec || r.score > curRec.score || (r.score === curRec.score && r.at < curRec.at)) {
      houseRecordByLevel[r.levelId] = r;
    }
    if (meUser && r.userId === meUser.id) myBestByLevel[r.levelId] = r;

    const p = players.get(r.userId) ?? { userId: r.userId, userName: r.userName, totalScore: 0, stars: 0, cleared: 0, saved: 0 };
    p.totalScore += r.score;
    p.stars += r.stars ?? 1;
    p.cleared += 1;
    p.saved += r.saved ?? 0;
    players.set(r.userId, p);
  }

  const leaderboard = [...players.values()].sort((a, b) => b.totalScore - a.totalScore || b.stars - a.stars);
  const orderedLevels = LEMMINGS_LEVELS.map(lvl => ({
    level: lvl,
    record: houseRecordByLevel[lvl.id] ?? null,
    mine: myBestByLevel[lvl.id] ?? null,
  }));

  return { all, houseRecordByLevel, myBestByLevel, leaderboard, orderedLevels };
}
