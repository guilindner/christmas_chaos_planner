// Secret Santa draw: a random permutation where nobody gives to themselves
// and no excluded pair (in either direction) is matched.

/**
 * @param {string[]} ids participant ids
 * @param {[string,string][]} exclusions pairs that must not be matched (symmetric)
 * @param {() => number} rand random source (injectable for tests)
 * @returns {Map<string,string>|null} giver -> receiver, or null if impossible
 */
export function drawSecretSanta(ids, exclusions = [], rand = Math.random) {
  if (ids.length < 2) return null;
  const banned = new Set();
  for (const [a, b] of exclusions) {
    banned.add(`${a}|${b}`);
    banned.add(`${b}|${a}`);
  }
  const ok = (g, r) => g !== r && !banned.has(`${g}|${r}`);

  const shuffle = arr => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // Randomized backtracking. Givers ordered by fewest options first to prune early.
  const givers = shuffle(ids).sort(
    (a, b) => ids.filter(r => ok(a, r)).length - ids.filter(r => ok(b, r)).length,
  );
  const used = new Set();
  const result = new Map();
  let steps = 0;

  const solve = i => {
    if (++steps > 200_000) return false;
    if (i === givers.length) return true;
    const g = givers[i];
    for (const r of shuffle(ids)) {
      if (used.has(r) || !ok(g, r)) continue;
      used.add(r);
      result.set(g, r);
      if (solve(i + 1)) return true;
      used.delete(r);
      result.delete(g);
    }
    return false;
  };

  return solve(0) ? result : null;
}
