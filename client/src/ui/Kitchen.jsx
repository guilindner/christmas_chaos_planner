import { useMemo, useState } from 'react';
import { Modal } from './Modal.jsx';
import { Check } from './Check.jsx';
import { useStore, act, store } from '../net.js';
import { AISLES, DISH_CATEGORIES } from '../../../shared/constants.js';

const CAT = { APPETIZER: '🥨 Appetizers', MAIN: '🍗 Mains', SIDE: '🥔 Sides', DESSERT: '🥧 Desserts', DRINK: '🍷 Drinks' };
const AISLE = { PRODUCE: '🥕 Produce', MEAT: '🥩 Meat', DAIRY: '🧀 Dairy', PANTRY: '🥫 Pantry', DRINKS: '🧃 Drinks', OTHER: '🛒 Other' };
const STATUS = {
  NEEDS_COOK: ['Needs a cook', 'st-red'],
  INGREDIENTS_NEEDED: ['Shopping needed', 'st-amber'],
  READY: ['Ready to cook', 'st-green'],
};

export function Kitchen() {
  const modal = useStore(s => s.modal);
  const tab = modal.tab ?? 'dishes';
  const setTab = t => store.set({ modal: { ...modal, tab: t } });
  return (
    <Modal title="Kitchen" icon="🍗" wide tabs={[['dishes', '🍽️ Dishes'], ['shopping', '🛒 Shopping list']]} tab={tab} onTab={setTab}>
      {tab === 'dishes' ? <Dishes /> : <Shopping />}
    </Modal>
  );
}

function Dishes() {
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('MAIN');
  const [cookMe, setCookMe] = useState(true);
  const [openId, setOpenId] = useState(null);
  const nameOf = id => data.users.find(u => u.id === id)?.name ?? '?';
  const isAdmin = data.users.find(u => u.id === me)?.isAdmin;

  const add = async e => {
    e.preventDefault();
    try {
      const r = await act('dish.add', { name, category, cookMe });
      setName(''); setOpenId(r.id);
    } catch { /* toasted */ }
  };

  const byCat = DISH_CATEGORIES.map(c => [c, data.dishes.filter(d => d.category === c)]);
  const counts = {
    total: data.dishes.length,
    unclaimed: data.dishes.filter(d => !d.cookId).length,
    mine: data.dishes.filter(d => d.cookId === me).length,
  };

  return (
    <div>
      <form className="row wrap add-form" onSubmit={add}>
        <input className="grow" value={name} onChange={e => setName(e.target.value)} placeholder="Add a dish (e.g. Garlic mashed potatoes)" maxLength={80} required aria-label="Dish name" />
        <select value={category} onChange={e => setCategory(e.target.value)} aria-label="Category">
          {DISH_CATEGORIES.map(c => <option key={c} value={c}>{CAT[c]}</option>)}
        </select>
        <label className="toggle-inline"><input type="checkbox" checked={cookMe} onChange={e => setCookMe(e.target.checked)} /> I'll cook it</label>
        <button className="btn primary" data-primary>Add dish</button>
      </form>
      <p className="muted small">{counts.total} dishes · {counts.unclaimed} still need a cook · you're cooking {counts.mine}</p>

      {data.dishes.length === 0 && <div className="empty">No dishes yet. Somebody has to bring the potatoes. 🥔</div>}
      {byCat.map(([c, dishes]) => dishes.length > 0 && (
        <section key={c} className="dish-cat">
          <h3>{CAT[c]}</h3>
          {dishes.map(d => {
            const [label, cls] = STATUS[d.status];
            const canDelete = isAdmin || d.createdBy === me || d.cookId === me;
            return (
              <article key={d.id} className={`dish ${openId === d.id ? 'open' : ''}`}>
                <div className="dish-row">
                  <button className="dish-name" onClick={() => setOpenId(openId === d.id ? null : d.id)} aria-expanded={openId === d.id}>
                    <span className="caret">{openId === d.id ? '▾' : '▸'}</span> {d.name}
                    <span className="muted small"> · {d.ingredients.length} ingredient{d.ingredients.length === 1 ? '' : 's'}</span>
                  </button>
                  <span className={`status ${cls}`}>{label}</span>
                  <span className="cook">{d.cookId ? <>👩‍🍳 {d.cookId === me ? 'You' : nameOf(d.cookId)}</> : <em className="muted">No cook</em>}</span>
                  {(!d.cookId || d.cookId === me) && (
                    <button className={`btn small ${d.cookId ? '' : 'primary'}`} data-primary={!d.cookId || undefined} onClick={() => act('dish.claim', { id: d.id })}>
                      {d.cookId ? 'Unclaim' : "I'll cook"}
                    </button>
                  )}
                  {canDelete && <button className="icon-btn" title="Delete dish" onClick={() => confirm(`Delete "${d.name}" and its ingredients?`) && act('dish.delete', { id: d.id })}>🗑️</button>}
                </div>
                {openId === d.id && <Ingredients dish={d} />}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}

function Ingredients({ dish }) {
  const [form, setForm] = useState({ name: '', quantity: '', aisle: 'PRODUCE' });
  const add = async e => {
    e.preventDefault();
    try { await act('ing.add', { dishId: dish.id, ...form }); setForm(f => ({ ...f, name: '', quantity: '' })); } catch { /* toasted */ }
  };
  return (
    <div className="ingredients">
      {dish.ingredients.length === 0 && <p className="muted small">No ingredients yet — add them and they appear on the shopping list instantly.</p>}
      <ul className="plain">
        {dish.ingredients.map(i => (
          <li key={i.id} className={`ing ${i.isBought ? 'bought' : ''}`}>
            <label className="check">
              <Check checked={i.isBought} onToggle={v => act('ing.bought', { id: i.id, value: v })} />
              <span>{i.quantity && <strong>{i.quantity} </strong>}{i.name}</span>
            </label>
            <span className="muted small">{AISLE[i.aisle]}</span>
            <button className="icon-btn" title="Remove ingredient" onClick={() => act('ing.delete', { id: i.id })}>✕</button>
          </li>
        ))}
      </ul>
      <form className="row wrap" onSubmit={add}>
        <input value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} placeholder="Qty (2 kg)" maxLength={40} style={{ width: 110 }} aria-label="Quantity" />
        <input className="grow" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Ingredient" maxLength={80} required aria-label="Ingredient" />
        <select value={form.aisle} onChange={e => setForm(f => ({ ...f, aisle: e.target.value }))} aria-label="Aisle">
          {AISLES.map(a => <option key={a} value={a}>{AISLE[a]}</option>)}
        </select>
        <button className="btn" data-primary>Add</button>
      </form>
    </div>
  );
}

function Shopping() {
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const [filter, setFilter] = useState('all');
  const [hideBought, setHideBought] = useState(false);
  const nameOf = id => data.users.find(u => u.id === id)?.name ?? '?';

  const items = useMemo(() => data.dishes.flatMap(d => d.ingredients.map(i => ({ ...i, dishName: d.name }))), [data.dishes]);
  const visible = items.filter(i =>
    (filter === 'all' || (filter === 'mine' && i.claimedBy === me) || (filter === 'open' && !i.claimedBy)) && !(hideBought && i.isBought));
  const total = items.length, bought = items.filter(i => i.isBought).length;

  return (
    <div className="shopping">
      <div className="progress" aria-label={`${bought} of ${total} bought`}><div style={{ width: `${total ? (bought / total) * 100 : 0}%` }} /></div>
      <p className="muted small">{bought} of {total} items bought</p>
      <div className="row wrap">
        <div className="seg small">
          {[['all', 'Everything'], ['open', 'Unclaimed'], ['mine', 'My list']].map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        <label className="toggle-inline"><input type="checkbox" checked={hideBought} onChange={e => setHideBought(e.target.checked)} /> Hide bought</label>
      </div>
      {total === 0 && <div className="empty">The list is empty. Add ingredients to dishes and they show up here, sorted by aisle.</div>}
      {AISLES.map(a => {
        const list = visible.filter(i => i.aisle === a);
        if (!list.length) return null;
        return (
          <section key={a} className="aisle">
            <h3>{AISLE[a]} <span className="muted small">({list.filter(i => !i.isBought).length} left)</span></h3>
            <ul className="plain">
              {list.map(i => (
                <li key={i.id} className={`ing big ${i.isBought ? 'bought' : ''}`}>
                  <label className="check">
                    <Check checked={i.isBought} onToggle={v => act('ing.bought', { id: i.id, value: v })} />
                    <span>{i.quantity && <strong>{i.quantity} </strong>}{i.name}<small className="muted"> for {i.dishName}</small></span>
                  </label>
                  {i.claimedBy && i.claimedBy !== me && <span className="tag">{nameOf(i.claimedBy)} is buying</span>}
                  {(!i.claimedBy || i.claimedBy === me) && !i.isBought && (
                    <button className={`btn small ${i.claimedBy ? 'on' : ''}`} data-primary={!i.claimedBy || undefined} onClick={() => act('ing.claim', { id: i.id })}>
                      {i.claimedBy ? '✓ I\'m buying' : 'I\'ll buy it'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
