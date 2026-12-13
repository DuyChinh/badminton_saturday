import { useEffect, useRef, useState } from 'react';

// Section menu for the game page: a sticky sidebar on desktop and a
// sticky, horizontally scrolling pill bar on phones and tablets.
// An item icon is an emoji, or an image path (starts with "/").
function NavIcon({ icon, size }) {
  if (typeof icon === 'string' && icon.startsWith('/')) {
    return <img src={icon} alt="" width={size} height={size} className={`shrink-0 object-contain ${icon.includes('online') ? 'rounded-lg' : ''}`} style={{ width: size, height: size }} draggable="false" />;
  }
  return <span className="text-center text-base leading-none" style={{ width: size }}>{icon}</span>;
}

export default function GameNav({ items }) {
  const [active, setActive] = useState(items[0]?.id);
  const barRef = useRef(null);

  // Keep the active pill visible in the phone bar.
  useEffect(() => {
    const bar = barRef.current;
    const pill = bar?.querySelector(`[data-nav="${active}"]`);
    if (!bar || !pill || bar.offsetParent === null) return;
    const left = pill.offsetLeft - bar.clientWidth / 2 + pill.clientWidth / 2;
    bar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [active]);

  useEffect(() => {
    const els = items.map((it) => document.getElementById(it.id)).filter(Boolean);
    if (!els.length) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (seen[0]) setActive(seen[0].target.id);
      },
      { rootMargin: '-90px 0px -55% 0px', threshold: 0 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);

  const go = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    setActive(id);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block">
        <nav className="sticky top-[92px] glass-card p-2.5" aria-label="Mục trong Đấu cầu">
          <div className="px-2.5 pt-1.5 pb-2 text-[10px] font-extrabold tracking-[0.18em] text-muted">ĐẤU CẦU</div>
          <ul className="space-y-0.5">
            {items.map((it) => {
              const on = active === it.id;
              return (
                <li key={it.id}>
                  <button
                    onClick={() => go(it.id)}
                    className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold transition-colors cursor-pointer ${
                      on ? 'bg-primary/15 text-primary' : 'text-main hover:bg-surface-hover'
                    }`}
                    aria-current={on ? 'true' : undefined}
                  >
                    <NavIcon icon={it.icon} size={26} />
                    <span className="flex-1 leading-snug">{it.label}</span>
                    {it.badge && (
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${it.badgeClass || 'bg-surface-hover text-muted'}`}>{it.badge}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      {/* Phone / tablet pill bar */}
      <nav className="lg:hidden sticky top-[72px] z-30 -mx-4 sm:-mx-6 mb-4 px-4 sm:px-6 py-2 backdrop-blur border-b border-border-color" style={{ background: 'color-mix(in srgb, var(--bg-main) 88%, transparent)' }} aria-label="Mục trong Đấu cầu">
        <div ref={barRef} className="relative flex gap-1.5 overflow-x-auto no-scrollbar">
          {items.map((it) => {
            const on = active === it.id;
            return (
              <button
                key={it.id}
                data-nav={it.id}
                onClick={() => go(it.id)}
                className={`shrink-0 flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold cursor-pointer ${
                  on ? 'bg-primary text-on-primary border-transparent' : 'border-border-color text-main'
                }`}
              >
                <NavIcon icon={it.icon} size={20} />
                {it.label}
                {it.badge && <span className={`rounded-full px-1.5 text-[10px] font-extrabold ${on ? 'bg-black/20' : it.badgeClass || 'bg-surface-hover text-muted'}`}>{it.badge}</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
