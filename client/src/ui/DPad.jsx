import { useEffect, useState } from 'react';
import { input } from '../house/HouseView.jsx';

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** On-screen D-pad for touch devices / small viewports. */
export function DPad() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse), (max-width: 700px)');
    const upd = () => setShow(mq.matches);
    upd();
    mq.addEventListener('change', upd);
    return () => mq.removeEventListener('change', upd);
  }, []);
  if (!show) return null;
  const press = d => e => { e.preventDefault(); input.dpad = { x: DIRS[d][0], y: DIRS[d][1] }; };
  const release = e => { e.preventDefault(); input.dpad = { x: 0, y: 0 }; };
  return (
    <div className="dpad" aria-label="Movement pad">
      {Object.keys(DIRS).map(d => (
        <button key={d} className={`dp ${d}`} aria-label={`Walk ${d}`}
          onPointerDown={press(d)} onPointerUp={release} onPointerCancel={release} onPointerLeave={release}
          onContextMenu={e => e.preventDefault()}>
          {{ up: '▲', down: '▼', left: '◀', right: '▶' }[d]}
        </button>
      ))}
    </div>
  );
}
