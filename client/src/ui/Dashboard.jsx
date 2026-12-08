import { useEffect, useState } from 'react';
import { Modal } from './Modal.jsx';
import { useStore, fetchStats, serverNow } from '../net.js';
import { panicStage, panicLevel } from '../../../shared/constants.js';
import { TipLayer, Card, Stat, HBars, Meter, SplitBar, Donut, StackedColumns, Heatmap, Empty, Legend, useTip, num, compact, pct } from './charts.jsx';

// Categorical slots (validated light on the #fffaf2 panel, dark on the Grinch #1c1f1c panel) live in styles.css as
// --viz-1..5; status colours as --viz-good/warn/serious/critical; the sequential ramp as --viz-seq-1..6.
const S = n => `var(--viz-${n})`;
const SEQ = [1, 2, 3, 4, 5, 6].map(n => `var(--viz-seq-${n})`);

const STAGE = {
  cozy: { icon: '☕', label: 'Cozy' }, festive: { icon: '🎶', label: 'Festive' }, hectic: { icon: '🏃', label: 'Hectic' },
  panic: { icon: '🚨', label: 'PANIC' }, arrived: { icon: '🎉', label: 'It’s here!' },
};
const CAT = { APPETIZER: 'Appetizers', MAIN: 'Mains', SIDE: 'Sides', DESSERT: 'Desserts', DRINK: 'Drinks' };
const AISLE = { PRODUCE: 'Produce', MEAT: 'Meat', DAIRY: 'Dairy', PANTRY: 'Pantry', DRINKS: 'Drinks', OTHER: 'Other' };
const ROOM = { living: 'Living room', kitchen: 'Kitchen', hall: 'Hallway', closet: 'Utility closet' };
const SERIES = [
  { key: 'chat', label: 'Chat', color: S(1) }, { key: 'drawing', label: 'Drawing', color: S(2) },
  { key: 'tree', label: 'Tree', color: S(3) }, { key: 'kitchen', label: 'Kitchen', color: S(4) },
  { key: 'gifts', label: 'Gifts & stockings', color: S(5) },
];

// world units are ~1 cm; a stride is ~60 cm; the house outline is 2 × (18 m + 11 m)
const metres = u => u / 100;
const HOUSE_LAP_M = 58;
// the 900 px wall canvas stands for a 3 m wide wall
const crayonMetres = px => (px / 900) * 3;

function CharIcon({ id }) {
  const k = 28 / 64; // the 64 px sprite drawn in a 28 px box; sheet cells are 96 px with a 16 px margin
  return (
    <span className="char-icon" aria-hidden="true"
      style={{ backgroundImage: `url(/art/chars/${id}.png)`, backgroundSize: `${8 * 96 * k}px auto`, backgroundPosition: `${-16 * k}px ${-16 * k}px` }} />
  );
}

function useNow() {
  const [t, setT] = useState(serverNow());
  useEffect(() => { const id = setInterval(() => setT(serverNow()), 1000); return () => clearInterval(id); }, []);
  return t;
}

export function Dashboard() {
  const [s, setS] = useState(null);
  const [err, setErr] = useState(null);
  const eventAt = useStore(st => st.data.settings.eventAt);
  const grinch = useStore(st => st.data.settings.grinch);
  const t = useNow();

  useEffect(() => {
    let alive = true;
    const load = () => fetchStats().then(d => { if (alive) { setS(d); setErr(null); } }, e => alive && setErr(e.message));
    load();
    const id = setInterval(load, 15_000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  return (
    <Modal title="North Pole Stats" icon="📊" wide>
      <TipLayer>
        <div className={`dash ${grinch ? 'is-grinch' : ''}`}>
          {err && !s && <p className="viz-empty">Couldn’t load the stats: {err}</p>}
          {!s && !err && <p className="viz-empty">Counting everything in the house…</p>}
          {s && <Body s={s} t={t} eventAt={eventAt} />}
        </div>
      </TipLayer>
    </Modal>
  );
}

function Body({ s, t, eventAt }) {
  const msLeft = eventAt - t;
  const stage = panicStage(msLeft);
  const ev = new Date(eventAt);
  const advStart = new Date(ev.getFullYear(), 11, 1).getTime();
  const adventPct = Math.max(0, Math.min(100, Math.round(((t - advStart) / (eventAt - advStart)) * 100)));
  const sleeps = Math.max(0, Math.round((startOfDay(eventAt) - startOfDay(t)) / 86_400_000));
  const { people: P, kitchen: K, gifts: G, tree: TR, stockings: ST, wall: W, chat: C, chaos: X, activity: A } = s;
  const walkedM = metres(P.walkedTotal);

  return (
    <>
      {/* ------------------------------------------------ headline */}
      <div className="viz-stats hero">
        <Stat icon="⏳" label="Until the big day" value={msLeft > 0 ? `${Math.floor(msLeft / 86_400_000)}d ${pad(msLeft / 3_600_000 % 24)}:${pad(msLeft / 60_000 % 60)}:${pad(msLeft / 1000 % 60)}` : 'Now!'} sub={ev.toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })} accent />
        <Stat icon="🛌" label="Sleeps left" value={num(sleeps)} sub={sleeps === 1 ? 'Last night of waiting!' : 'nights of waiting'} />
        <Stat icon={STAGE[stage].icon} label="Panic level" value={STAGE[stage].label} sub={`${Math.round(panicLevel(msLeft) * 100)}% on the gauge`} />
        <Stat icon="👥" label="In the house" value={`${P.online} / ${P.members}`} sub={`${P.asleep} asleep on the floor`} />
        <Stat icon="🎁" label="Gift pile" value={num(G.pile)} sub="presents bought so far" />
        <Stat icon="🎄" label="Ornaments" value={num(TR.ornaments)} sub={`${pct(TR.ornaments, TR.capacity)}% of the tree’s capacity`} />
      </div>

      <div className="dash-grid">
        {/* ------------------------------------------------ countdown */}
        <h2 className="dash-section">⏳ The countdown</h2>
        <Card title="Advent calendar" sub={`${adventPct}% of the way from December 1st to the big day`} span={2}>
          <Advent eventAt={eventAt} t={t} />
        </Card>
        <Card title="Time left, every way you can slice it">
          <div className="viz-stats">
            <Stat label="Hours" value={num(Math.max(0, msLeft / 3_600_000))} />
            <Stat label="Minutes" value={compact(Math.max(0, msLeft / 60_000))} />
            <Stat label="Seconds" value={compact(Math.max(0, msLeft / 1000))} />
            <Stat label="Weekends left" value={num(weekendsBetween(t, eventAt))} />
            <Stat label="Carols you could play" value={compact(Math.max(0, msLeft / 210_000))} sub="at 3½ min each" />
            <Stat label="Heartbeats" value={compact(Math.max(0, msLeft / 60_000 * 70))} sub="at 70 bpm" />
          </div>
        </Card>

        {/* ------------------------------------------------ household */}
        <h2 className="dash-section">🏠 The household</h2>
        <Card title="Who is here" sub={`Founded by ${P.founder ?? '—'} · newest arrival: ${P.newest ?? '—'}`}>
          <div className="viz-stats">
            <Stat label="Members" value={num(P.members)} />
            <Stat label="Online now" value={num(P.online)} />
            <Stat label="Asleep" value={num(P.asleep)} sub="offline 8 h+" />
            <Stat label="Hosts" value={num(P.hosts)} />
          </div>
          <h4>Where everyone is right now</h4>
          <HBars rows={Object.entries(P.rooms).map(([k, n]) => ({ key: k, label: ROOM[k], n }))} empty="Nobody is online right now." />
        </Card>
        <Card title="Costume census" sub="Which characters people chose"
          table={{ head: ['Character', 'People'], rows: P.characters.map(c => [c.name, c.n]) }}>
          <HBars rows={P.characters.map(c => ({ key: c.key, label: c.name, n: c.n, icon: <CharIcon id={c.key} /> }))} empty="Nobody has picked a costume yet." />
        </Card>
        <Card title="Steps around the house" sub={`${num(walkedM)} m walked in total ≈ ${(walkedM / HOUSE_LAP_M).toFixed(1)} laps of the house ≈ ${compact(walkedM / 0.6)} steps`}
          table={{ head: ['Person', 'Metres'], rows: P.walkers.map(w => [w.name, num(metres(w.n))]) }}>
          <HBars rows={P.walkers.map(w => ({ key: w.key, label: w.name, n: metres(w.n) }))} unit=" m" empty="Nobody has walked anywhere yet." />
        </Card>

        {/* ------------------------------------------------ kitchen */}
        <h2 className="dash-section">🍗 The feast</h2>
        <Card title="Menu status" sub={`${num(K.dishes)} dishes · ${num(K.ingredients)} ingredients on the list`}>
          <SplitBar parts={[
            { label: 'Needs a cook', icon: '🧑‍🍳', n: K.status.NEEDS_COOK, color: 'var(--viz-serious)' },
            { label: 'Shopping', icon: '🛒', n: K.status.INGREDIENTS_NEEDED, color: 'var(--viz-warn)' },
            { label: 'Ready', icon: '✅', n: K.status.READY, color: 'var(--viz-good)' },
          ]} />
          <Meter label="Ingredients bought" value={K.bought} max={K.ingredients} />
          <Meter label="Ingredients someone promised to buy" value={K.claimedIngredients} max={K.ingredients} color={S(3)} />
          {K.biggestDish && K.biggestDish.n > 0 && <p className="viz-note">Most demanding dish: <strong>{K.biggestDish.name}</strong> ({K.biggestDish.n} ingredients)</p>}
        </Card>
        <Card title="Dishes by course" table={{ head: ['Course', 'Dishes'], rows: K.byCategory.map(c => [CAT[c.key], c.n]) }}>
          <HBars rows={K.byCategory.map(c => ({ key: c.key, label: CAT[c.key], n: c.n }))} empty="The menu is empty. Suspicious." />
        </Card>
        <Card title="Shopping list by aisle" sub="Bought vs still to buy"
          table={{ head: ['Aisle', 'Bought', 'To buy'], rows: K.aisles.map(a => [AISLE[a.key], a.bought, a.toBuy]) }}>
          <AisleBars aisles={K.aisles} />
        </Card>
        <Card title="Head chefs" sub="Dishes each person is cooking" table={{ head: ['Cook', 'Dishes'], rows: K.cooks.map(c => [c.name, c.n]) }}>
          <HBars rows={K.cooks.map(c => ({ key: c.key, label: c.name, n: c.n }))} empty="No one has volunteered to cook yet." />
        </Card>
        <Card title="Shopping heroes" sub="Ingredients bought, by who claimed them" table={{ head: ['Shopper', 'Bought'], rows: K.shoppers.map(c => [c.name, c.n]) }}>
          <HBars rows={K.shoppers.map(c => ({ key: c.key, label: c.name, n: c.n }))} empty="Nothing bought yet." />
        </Card>

        <Card title="Kitchen trivia">
          <div className="viz-stats">
            <Stat label="Ingredients per dish" value={K.dishes ? (K.ingredients / K.dishes).toFixed(1) : '0'} />
            <Stat label="Courses covered" value={`${K.byCategory.filter(c => c.n).length} / ${K.byCategory.length}`} />
            <Stat label="Dishes with no ingredients" value={num(K.emptyDishes)} sub="mystery recipes" />
            <Stat label="Ingredients nobody claimed" value={num(K.ingredients - K.claimedIngredients)} />
            <Stat label="Still to buy" value={num(K.ingredients - K.bought)} />
            <Stat label="Dishes ready" value={`${pct(K.status.READY, K.dishes)}%`} />
          </div>
        </Card>

        {/* ------------------------------------------------ gifts */}
        <h2 className="dash-section">🎁 Gifts</h2>
        <Card title="Secret Santa" sub={G.drawn ? 'Names are drawn. Only counts here, never who has whom.' : 'Names have not been drawn yet'}>
          <div className="viz-stats">
            <Stat label="Participants" value={num(G.participants)} />
            <Stat label="Budget cap" value={`$${num(G.budgetCap)}`} />
            <Stat label="Max total spend" value={`$${num(G.budgetCap * G.participants)}`} />
          </div>
          {G.drawn ? <Meter label="Secret Santa gifts bought" value={G.bought} max={G.participants} color="var(--viz-good)" /> : <Empty>The host draws names from the tree.</Empty>}
        </Card>
        <Card title="Wishlists">
          <div className="viz-stats">
            <Stat label="Wishes" value={num(G.wishes)} />
            <Stat label="Per person" value={G.wishers ? (G.wishes / Math.max(1, s.people.members)).toFixed(1) : '0'} />
            <Stat label="With a link" value={`${pct(G.wishesWithLinks, G.wishes)}%`} />
            <Stat label="Below 3 wishes" value={num(G.belowMin)} sub="people (nudge them)" />
          </div>
        </Card>
        <Card title="Other people’s wishes" sub="Your own list is left out, so it stays a surprise">
          <Meter label="Claimed by someone" value={G.othersClaimed} max={G.othersWishes} color={S(1)} />
          <Meter label="Already bought" value={G.othersPurchased} max={G.othersWishes} color="var(--viz-good)" />
        </Card>

        {/* ------------------------------------------------ tree */}
        <h2 className="dash-section">🎄 The tree</h2>
        <Card title="Classic vs chaotic" sub={TR.topper ? `Topper: ${TR.topper.type.replace(/-/g, ' ')} by ${TR.topper.owner}` : 'Nobody owns the top of the tree yet'}>
          <Donut centre="ornaments" parts={[{ label: 'Classic', n: TR.kinds.classic, color: S(1) }, { label: 'Chaotic', n: TR.kinds.chaotic, color: S(2) }]} />
          <Meter label="Tree fullness" value={TR.ornaments} max={TR.capacity} color={S(3)} />
        </Card>
        <Card title="Ornaments by type" table={{ head: ['Ornament', 'Hung'], rows: TR.types.map(o => [o.name, o.n]) }}>
          <HBars rows={TR.types.map(o => ({ key: o.key, label: o.name, n: o.n }))} empty="The tree is bare." />
        </Card>
        <Card title="Top decorators" table={{ head: ['Decorator', 'Ornaments'], rows: TR.decorators.map(d => [d.name, d.n]) }}>
          <HBars rows={TR.decorators.map(d => ({ key: d.key, label: d.name, n: d.n }))} empty="Nobody has decorated yet." />
          <div className="viz-stats">
            <Stat label="Topper changes" value={num(TR.topperChanges)} />
            <Stat label="Topper steals" value={num(TR.topperSteals)} sub="👑 knocked off" />
            <Stat label="With a note" value={num(TR.withNotes)} />
          </div>
        </Card>

        {/* ------------------------------------------------ stockings */}
        <h2 className="dash-section">🧦 Stockings</h2>
        <Card title="On the mantle">
          <Meter label="Stockings hung" value={ST.hung} max={ST.members} />
          <div className="viz-stats">
            <Stat label="Things stuffed" value={num(ST.items)} />
            <Stat label="Per stocking" value={ST.hung ? (ST.items / ST.hung).toFixed(1) : '0'} />
            <Stat label="Fullest" value={ST.fullest?.n ? ST.fullest.name : '—'} sub={ST.fullest?.n ? `${ST.fullest.n} things` : ''} />
          </div>
        </Card>
        <Card title="What went in">
          <SplitBar parts={[
            { label: 'Notes', icon: '💌', n: ST.notes, color: S(1) },
            { label: 'Trinkets', icon: '🎁', n: ST.trinkets, color: S(2) },
            { label: 'Coal', icon: '🪨', n: ST.coal, color: S(3) },
          ]} />
        </Card>
        <Card title="Trinket mix" sub={ST.sealed ? 'Sealed until the big day' : 'Revealed!'}>
          {ST.sealed
            ? <Empty>🔒 Stockings are sealed. The trinket mix is revealed on {new Date(eventAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.</Empty>
            : <HBars rows={(ST.trinketMix ?? []).map(x => ({ key: x.key, label: x.key, n: x.n }))} empty="No trinkets at all. Cold." />}
        </Card>

        {/* ------------------------------------------------ wall */}
        <h2 className="dash-section">🎨 The drawing wall</h2>
        <Card title="Art supplies used">
          <div className="viz-stats">
            <Stat label="Strokes" value={num(W.strokes)} />
            <Stat label="Stamps" value={num(W.stamps)} />
            <Stat label="Crayon trail" value={`${crayonMetres(W.ink).toFixed(1)} m`} sub="if the wall were 3 m wide" />
          </div>
          <h4>Most used colours</h4>
          <HBars rows={W.colors.map(c => ({ key: c.key, label: c.key, n: c.n, color: c.key, literal: true, title: `Colour ${c.key}` }))} empty="Nobody has drawn anything yet." />
        </Card>
        <Card title="Stamps" table={{ head: ['Stamp', 'Used'], rows: W.stampTypes.map(x => [x.key, x.n]) }}>
          <HBars rows={W.stampTypes.map(x => ({ key: x.key, label: x.key, n: x.n }))} empty="No stamps yet." />
        </Card>
        <Card title="Busiest artists" table={{ head: ['Artist', 'Strokes + stamps'], rows: W.artists.map(a => [a.name, a.n]) }}>
          <HBars rows={W.artists.map(a => ({ key: a.key, label: a.name, n: a.n }))} empty="The wall is still blank." />
        </Card>

        {/* ------------------------------------------------ chat & chaos */}
        <h2 className="dash-section">💬 Chat & chaos</h2>
        <Card title="The group chat">
          <div className="viz-stats">
            <Stat label="Messages" value={num(C.messages)} />
            <Stat label="Words" value={compact(C.words)} />
            <Stat label="“Ho ho”s" value={num(C.hoho)} />
            <Stat label="Questions" value={num(C.questions)} />
            <Stat label="Shouting" value={num(C.shouting)} sub="!! or CAPS" />
            <Stat label="House announcements" value={num(C.system)} />
          </div>
          {C.longest && <p className="viz-note">Longest message: <strong>{C.longest.name}</strong>, {C.longest.length} characters.</p>}
        </Card>
        <Card title="Chattiest people" table={{ head: ['Person', 'Messages'], rows: C.talkers.map(x => [x.name, x.n]) }}>
          <HBars rows={C.talkers.map(x => ({ key: x.key, label: x.name, n: x.n }))} empty="Total silence." />
        </Card>
        <Card title="Favourite emoji" table={{ head: ['Emoji', 'Uses'], rows: C.emoji.map(x => [x.key, x.n]) }}>
          <HBars rows={C.emoji.map(x => ({ key: x.key, label: x.key, n: x.n }))} empty="No emoji yet 😐" />
        </Card>
        <Card title="Chaos report" span={3}>
          <div className="viz-stats">
            <Stat icon={X.grinchActive ? '💚' : '🎄'} label="Grinch mode" value={X.grinchActive ? 'ON' : 'Off'} accent={X.grinchActive} />
            <Stat label="Breaker flips" value={num(X.grinchFlips)} />
            <Stat label="Minutes under Grinch rule" value={num(X.grinchMinutes)} />
            <Stat label="Sleeper pokes" value={num(X.pokes)} />
            <Stat label="Sharpie mustaches" value={num(X.mustaches)} />
            <Stat label="Sharpie unibrows" value={num(X.unibrows)} />
            <Stat label="Faces doodled right now" value={num(P.doodlesNow)} />
            <Stat label="Wake-ups" value={num(X.wakeUps)} />
            <Stat label="Quick-jumps" value={num(X.teleports)} />
          </div>
        </Card>
        {s.arcade && (
          <>
            <Card title="🕹️ Elf Lemmings" span={2} sub={s.arcade.topScore ? `Top run: ${s.arcade.topScore.name} (${num(s.arcade.topScore.score)} pts)` : 'Arcade cabinet in the living room'}>
              <div className="viz-stats">
                <Stat label="Levels cleared" value={`${s.arcade.levelsCleared}/${s.arcade.totalLevels}`} />
                <Stat label="Total wins" value={num(s.arcade.wins)} />
                <Stat label="Elves saved" value={num(s.arcade.elvesSaved)} />
              </div>
            </Card>
            <Card title="Arcade leaders" table={{ head: ['Player', 'Total Score'], rows: s.arcade.leaders.map(a => [a.name, a.n]) }}>
              <HBars rows={s.arcade.leaders.map(a => ({ key: a.key, label: a.name, n: a.n }))} empty="No arcade scores yet." />
            </Card>
          </>
        )}

        {/* ------------------------------------------------ activity */}
        <h2 className="dash-section">📈 Activity</h2>
        <Card title="Last 14 days" sub="Everything people did, per day" span={3}
          table={{ head: ['Day', ...SERIES.map(x => x.label)], rows: A.daily.map(d => [d.label, ...SERIES.map(x => d[x.key])]) }}>
          <StackedColumns data={A.daily} series={SERIES} width={1160} height={220} />
        </Card>
        <Card title="When the house is busiest" sub="Weekday × hour, your local time" span={3}
          table={{ head: ['Day', ...Array.from({ length: 24 }, (_, h) => `${h}h`)], rows: A.heat.map((r, d) => [['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d], ...r]) }}>
          <Heatmap grid={A.heat} ramp={SEQ} />
        </Card>
      </div>
      <p className="viz-foot muted small">Refreshes every 15 seconds. Distances assume 1 px ≈ 1 cm. Secret Santa pairs, your own wish claims and sealed stocking contents are never shown.</p>
    </>
  );
}

function AisleBars({ aisles }) {
  const tip = useTip();
  const rows = aisles.filter(a => a.bought + a.toBuy > 0);
  const max = Math.max(1, ...rows.map(a => a.bought + a.toBuy));
  if (!rows.length) return <Empty>The shopping list is empty.</Empty>;
  return (
    <>
      <div className="viz-hbars">
        {rows.map(a => (
          <div className="viz-hbar" key={a.key} {...tip([AISLE[a.key], `Bought: ${a.bought}`, `To buy: ${a.toBuy}`])}>
            <span className="viz-hbar-label">{AISLE[a.key]}</span>
            <span className="viz-hbar-track stacked">
              {a.bought > 0 && <span className="viz-hbar-fill seg" style={{ width: `${(a.bought / max) * 100}%`, background: S(1) }}/>}
              {a.toBuy > 0 && <span className="viz-hbar-fill" style={{ width: `${(a.toBuy / max) * 100}%`, background: S(2) }}/>}
            </span>
            <span className="viz-hbar-value">{a.bought + a.toBuy}</span>
          </div>
        ))}
      </div>
      <Legend items={[{ label: 'Bought', color: S(1) }, { label: 'To buy', color: S(2) }]} />
    </>
  );
}

function Advent({ eventAt, t }) {
  const ev = new Date(eventAt);
  const today = new Date(t);
  const sameMonth = today.getFullYear() === ev.getFullYear() && today.getMonth() === 11;
  const lastDay = ev.getMonth() === 11 ? ev.getDate() : 24;
  return (
    <ol className="advent" aria-label="Advent calendar">
      {Array.from({ length: Math.max(24, lastDay) }, (_, i) => i + 1).map(d => {
        const state = !sameMonth ? (today > ev ? 'open' : 'shut') : d < today.getDate() ? 'open' : d === today.getDate() ? 'today' : 'shut';
        const big = d === lastDay;
        return (
          <li key={d} className={`door ${state} ${big ? 'big' : ''}`} title={state === 'open' ? `December ${d}: done` : state === 'today' ? 'Today!' : `December ${d}`}>
            <span className="door-n">{d}</span>
            <span className="door-icon" aria-hidden="true">{state === 'open' ? '✓' : state === 'today' ? '★' : big ? '🎄' : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

const pad = v => String(Math.floor(Math.max(0, v))).padStart(2, '0');
const startOfDay = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
function weekendsBetween(a, b) {
  let n = 0;
  const d = new Date(startOfDay(a));
  while (d.getTime() < b) { if (d.getDay() === 6) n++; d.setDate(d.getDate() + 1); }
  return n;
}
