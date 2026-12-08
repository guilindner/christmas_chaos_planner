import { useEffect, useState } from 'react';

/** Checkbox bound to server state that flips immediately (optimistic) and reverts if the action fails. */
export function Check({ checked, onToggle, ...rest }) {
  const [pending, setPending] = useState(null);
  useEffect(() => setPending(null), [checked]);
  return (
    <input
      type="checkbox"
      checked={pending ?? checked}
      onChange={e => {
        const v = e.target.checked;
        setPending(v);
        Promise.resolve(onToggle(v)).catch(() => setPending(null));
      }}
      {...rest}
    />
  );
}
