'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/brand/icons';
import { insuranceFilterOptions, type InsuranceItem } from '@/domain/delivery/insurance-right';

// Ticks any number of HOSxP rights, or a whole scheme at once (UC บัตรทอง); nothing ticked means every right.
// The list narrows as boxes are ticked; "ตกลง" only closes the box.
export function InsuranceRightSelect({ items, value, onChange }: { items: InsuranceItem[]; value: ReadonlySet<string>; onChange: (value: Set<string>) => void }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const options = insuranceFilterOptions(items);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: MouseEvent) => { if (!wrapper.current?.contains(event.target as Node)) setOpen(false); };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const allRights = options.flatMap((group) => group.rights);
  // A ticked right no patient here has (e.g. after changing the date) does not count.
  const ticked = allRights.filter((right) => value.has(right.key));
  const tickedPatients = ticked.reduce((sum, right) => sum + right.count, 0);
  // A scheme ticked whole reads as the scheme; otherwise each ticked right counts on its own.
  const parts = options.flatMap((group) => {
    const on = group.rights.filter((right) => value.has(right.key));
    return on.length === group.rights.length ? [group.label] : on.map((right) => right.name);
  });
  const summary = ticked.length === 0
    ? `ทุกสิทธิ (${items.length} ราย)`
    : parts.length === 1 ? `${parts[0]} (${tickedPatients} ราย)` : `เลือก ${parts.length} สิทธิ (${tickedPatients} ราย)`;

  function setKeys(keys: string[], on: boolean) {
    const next = new Set(value);
    for (const key of keys) if (on) next.add(key); else next.delete(key);
    onChange(next);
  }

  return (
    <div className="date-picker right-picker" ref={wrapper}>
      <span id={labelId} className="date-picker-label">สิทธิการรักษา</span>
      <button type="button" className="date-picker-trigger" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={labelId} aria-describedby={`${labelId}-value`} onClick={() => setOpen(!open)}>
        <span id={`${labelId}-value`} className="right-picker-summary" title={summary}>{summary}</span>
        <Icon name="chevron" size={16} />
      </button>
      {open && (
        <div role="dialog" aria-label="เลือกสิทธิการรักษา" className="date-picker-popover right-picker-popover">
          <label className="right-picker-row">
            <input type="checkbox" checked={ticked.length === 0} onChange={() => onChange(new Set())} />
            <span>ทุกสิทธิ</span><small>{items.length} ราย</small>
          </label>
          {options.map((group) => {
            const keys = group.rights.map((right) => right.key);
            const count = keys.filter((key) => value.has(key)).length;
            const single = group.rights.length === 1 && group.rights[0].name === group.label;
            return (
              <fieldset key={group.group} className="right-picker-group">
                <label className="right-picker-row right-picker-scheme">
                  <input type="checkbox" checked={count === keys.length} ref={(box) => { if (box) box.indeterminate = count > 0 && count < keys.length; }}
                    onChange={() => setKeys(keys, count < keys.length)} />
                  <span>{group.label}</span><small>{group.count} ราย</small>
                </label>
                {!single && group.rights.map((right) => (
                  <label key={right.key} className="right-picker-row right-picker-right">
                    <input type="checkbox" checked={value.has(right.key)} onChange={(event) => setKeys([right.key], event.target.checked)} />
                    <span>{right.name}</span><small>{right.count}</small>
                  </label>
                ))}
              </fieldset>
            );
          })}
          <div className="right-picker-actions">
            <button type="button" className="btn btn-secondary btn-small" disabled={ticked.length === 0} onClick={() => onChange(new Set())}>ล้างที่เลือก</button>
            <button type="button" className="btn btn-primary btn-small" onClick={() => setOpen(false)}>ตกลง</button>
          </div>
        </div>
      )}
    </div>
  );
}
