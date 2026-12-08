'use client';

import { useEffect, useState, type ReactNode } from 'react';

export type SettingsTab = { id: string; label: string; icon: string };

export function SettingsTabs({ tabs, children }: { tabs: SettingsTab[]; children: ReactNode }) {
  const [active, setActive] = useState(tabs[0].id);

  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (tabs.some((tab) => tab.id === id)) setActive(id);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [tabs]);

  function choose(id: string) {
    setActive(id);
    window.history.replaceState(null, '', `#${id}`);
  }

  return (
    <>
      <nav className="settings-tabs" role="tablist" aria-label="หมวดการตั้งค่า">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={tab.id === active} aria-controls={tab.id} className={tab.id === active ? 'on' : undefined} onClick={() => choose(tab.id)}>
            <span aria-hidden="true">{tab.icon}</span> {tab.label}
          </button>
        ))}
      </nav>
      <style>{`.settings-panels section[aria-labelledby]:not([aria-labelledby="${active}"]){display:none}`}</style>
      <div className="settings-panels" data-active={active}>{children}</div>
    </>
  );
}
