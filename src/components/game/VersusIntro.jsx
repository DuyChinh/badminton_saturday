import { useEffect, useState } from 'react';
import AthleteStage from './AthleteStage';
import { Avatar, TierBadge } from './Leaderboard';
import { GearArt } from './ShopPanel';
import { colorDistance } from '../../game/gearUtil';

// Full-screen BWF Broadcast Pre-Match Lobby:
// - Live 3D dual athlete showcase with instant jersey switching for User & Bot
// - Unclipped championship metallic VS emblem
// - Stat comparison bars + explicit Ready CTA before entering the court
const ROWS = [
  { k: 'power', label: 'Lực đập', icon: '💥' },
  { k: 'control', label: 'Kiểm soát', icon: '🎯' },
  { k: 'speed', label: 'Tốc độ', icon: '👟' },
  { k: 'endurance', label: 'Bền sức', icon: '🫁' },
];

function Bar({ row, a, b, ca, cb }) {
  return (
    <div className="vs-row">
      <span className="vs-val" style={{ textAlign: 'left' }}>{a}</span>
      <div className="vs-track">
        <div className="vs-fill vs-fill-l" style={{ width: `${Math.min(50, a / 2)}%`, background: ca, opacity: a >= b ? 1 : 0.72 }} />
        <span className="vs-label"><span aria-hidden="true">{row.icon}</span> {row.label}</span>
        <div className="vs-fill vs-fill-r" style={{ width: `${Math.min(50, b / 2)}%`, background: cb, opacity: b >= a ? 1 : 0.72 }} />
      </div>
      <span className="vs-val" style={{ textAlign: 'right' }}>{b}</span>
    </div>
  );
}

function JerseyPicker({
  title,
  shirts = [],
  selectedId,
  accent,
  align = 'left',
  onSelect,
  onRandom = null,
  readOnlyLabel = null,
}) {
  if (!shirts.length) return null;
  const activeItem = shirts.find((s) => s.id === selectedId) || shirts[0];

  return (
    <div
      className={`vs-kit-panel ${align === 'right' ? 'is-right' : ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="vs-kit-head">
        <span className="vs-kit-title">👕 {title}</span>
        {onRandom && shirts.length > 1 && (
          <button
            type="button"
            onClick={onRandom}
            className="vs-kit-rand cursor-pointer"
            title="Chọn ngẫu nhiên áo"
          >
            🎲 Ngẫu nhiên
          </button>
        )}
      </div>

      {readOnlyLabel ? (
        <div className="vs-kit-readonly">
          <GearArt item={activeItem} size={32} />
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold text-white truncate">{activeItem?.name || readOnlyLabel}</div>
            <div className="text-[10px] text-slate-300/75">{readOnlyLabel}</div>
          </div>
        </div>
      ) : (
        <>
          <div className="vs-kit-strip" role="listbox" aria-label={title}>
            {shirts.map((item) => {
              const active = item.id === activeItem?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => onSelect?.(item.id)}
                  title={item.name}
                  className={`vs-kit-btn cursor-pointer ${active ? 'is-active' : ''}`}
                  style={active ? { borderColor: accent, boxShadow: `0 0 14px ${accent}66` } : undefined}
                >
                  <GearArt item={item} size={34} />
                  {active && (
                    <span className="vs-kit-check" style={{ background: accent }}>
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="vs-kit-name" title={activeItem?.name}>
            {activeItem?.name || 'Áo thi đấu'}
          </div>
        </>
      )}
    </div>
  );
}

export default function VersusIntro({
  me,
  opp,
  partner = null,
  opp2 = null,
  colors,
  looks,
  stats,
  subtitle,
  prize,
  requireReady = false,
  seconds = 3,
  userShirts = [],
  botShirts = [],
  userShirtId = null,
  botShirtId = null,
  onSelectUserShirt = null,
  onSelectBotShirt = null,
  onCancel = null,
  onDone,
}) {
  const [left, setLeft] = useState(seconds);

  // Online mode uses server-synchronized countdown; Bot/Practice/Tournament mode waits for Ready button!
  useEffect(() => {
    if (requireReady) return undefined;
    const t0 = performance.now();
    const id = setInterval(() => {
      const rem = seconds - (performance.now() - t0) / 1000;
      if (rem <= 0) {
        clearInterval(id);
        onDone?.();
      } else {
        setLeft(Math.ceil(rem));
      }
    }, 100);
    return () => clearInterval(id);
  }, [requireReady, seconds, onDone]);

  // Keyboard shortcut: Enter or Space confirms Ready cleanly
  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        if (document.activeElement?.tagName === 'BUTTON') return;
        e.preventDefault();
        onDone?.();
      } else if (e.code === 'Escape' && onCancel) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone, onCancel]);

  const total = (s) => Math.round(ROWS.reduce((sum, r) => sum + s[r.k], 0) / ROWS.length);
  const isDoubles = !!(partner || opp2);

  const curUserShirt = userShirts.find((s) => s.id === userShirtId) || userShirts[0];
  const curBotShirt = botShirts.find((s) => s.id === botShirtId) || botShirts[0];
  const kitClash =
    curUserShirt?.look?.color &&
    curBotShirt?.look?.color &&
    colorDistance(curUserShirt.look.color, curBotShirt.look.color) < 115;

  const shuffleBotShirt = () => {
    if (!onSelectBotShirt || botShirts.length <= 1) return;
    const myColor = curUserShirt?.look?.color || '#F8FAFC';
    const others = botShirts.filter((s) => s.id !== botShirtId);
    const contrasting = others.filter((s) => colorDistance(myColor, s.look?.color) >= 135);
    const pool = contrasting.length ? contrasting : others;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) onSelectBotShirt(pick.id);
  };

  return (
    <div className="vs-root" role="dialog" aria-modal="true" aria-label="Chuẩn bị vào trận">
      <div className="vs-bg" style={{ '--c0': colors[0], '--c1': colors[1] }} />
      <div className="vs-grid-overlay" aria-hidden="true" />

      {/* Live 3D Dual Athletes updating immediately when shirts change */}
      <div className="vs-stage">
        <AthleteStage
          count={2}
          looks={[looks?.[0], looks?.[1]]}
          names={[me.name, opp.name]}
          colors={[colors[0], colors[1]]}
        />
      </div>

      {/* Top Broadcast Header */}
      <div className="vs-top">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="vs-back-btn cursor-pointer"
            title="Quay lại sảnh (Esc)"
          >
            ← Quay lại
          </button>
        )}
        <div className="vs-title-wrap">
          <div className="vs-title">{subtitle}</div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {prize && <div className="vs-prize">{prize}</div>}
            {kitClash && (
              <div className="vs-clash-warn">⚠️ Màu áo 2 bên khá giống nhau</div>
            )}
          </div>
        </div>
      </div>

      {/* Left Broadcast Player Card + User Jersey Selector */}
      <div className="vs-side vs-side-l">
        <div className="vs-player-card" style={{ borderColor: `${colors[0]}55` }}>
          <div className="vs-card-bar" style={{ background: colors[0] }} />
          <div className="flex items-center gap-2.5">
            <Avatar src={me.avatarUrl} name={me.name} color={colors[0]} size={44} />
            <div className="min-w-0">
              <div className="vs-name">{me.flag || '🇻🇳'} {me.name}</div>
              {isDoubles && partner && (
                <div className="vs-meta" style={{ color: '#7dd3fc', fontWeight: 700 }}>
                  + {partner.name}
                </div>
              )}
              {me.rating != null && (
                <div className="vs-meta"><TierBadge rating={me.rating} small /> <span>{me.rating}</span></div>
              )}
            </div>
          </div>
          <div className="vs-total" style={{ color: colors[0] }}>
            {total(stats[0])}
            <small>{isDoubles ? 'SỨC MẠNH ĐỘI' : 'SỨC MẠNH'}</small>
          </div>
        </div>

        <JerseyPicker
          title={isDoubles ? 'Áo đội bạn' : 'Chọn áo của bạn'}
          shirts={userShirts}
          selectedId={userShirtId}
          accent={colors[0]}
          align="left"
          onSelect={onSelectUserShirt}
        />
      </div>

      {/* Right Broadcast Player Card + Bot Jersey Selector */}
      <div className="vs-side vs-side-r">
        <div className="vs-player-card is-right" style={{ borderColor: `${colors[1]}55` }}>
          <div className="vs-card-bar" style={{ background: colors[1] }} />
          <div className="flex items-center justify-end gap-2.5">
            <div className="min-w-0 text-right">
              <div className="vs-name">{opp.flag || '🇻🇳'} {opp.name}</div>
              {isDoubles && opp2 && (
                <div className="vs-meta justify-end" style={{ color: '#fda4af', fontWeight: 700 }}>
                  + {opp2.name}
                </div>
              )}
              {opp.rating != null && (
                <div className="vs-meta justify-end"><TierBadge rating={opp.rating} small /> <span>{opp.rating}</span></div>
              )}
            </div>
            <Avatar src={opp.avatarUrl} name={opp.name} color={colors[1]} size={44} />
          </div>
          <div className="vs-total" style={{ color: colors[1] }}>
            {total(stats[1])}
            <small>{isDoubles ? 'SỨC MẠNH ĐỘI' : 'SỨC MẠNH'}</small>
          </div>
        </div>

        <JerseyPicker
          title={onSelectBotShirt ? (isDoubles ? 'Chọn áo đội Bot' : 'Chọn áo Bot') : 'Áo đối thủ'}
          shirts={botShirts}
          selectedId={botShirtId}
          accent={colors[1]}
          align="right"
          onSelect={onSelectBotShirt}
          onRandom={onSelectBotShirt ? shuffleBotShirt : null}
          readOnlyLabel={!onSelectBotShirt ? 'Trang phục thi đấu của đối thủ' : null}
        />
      </div>

      {/* Unclipped Championship Broadcast VS Emblem */}
      <div className="vs-emblem" aria-hidden="true">
        <div className="vs-emblem-halo" />
        <div className="vs-emblem-slash" />
        <div className="vs-vs">VS</div>
      </div>

      {/* Bottom Comparison Bars + Mandatory Ready Button */}
      <div className="vs-bottom">
        <div className="vs-bars">
          {ROWS.map((r) => (
            <Bar key={r.k} row={r} a={stats[0][r.k]} b={stats[1][r.k]} ca={colors[0]} cb={colors[1]} />
          ))}
        </div>

        <div className="vs-cta-wrap">
          <button
            type="button"
            onClick={() => onDone?.()}
            className="vs-ready-btn cursor-pointer"
          >
            <span className="text-lg leading-none">🏸</span>
            <span>{requireReady ? 'SẴN SÀNG · VÀO TRẬN!' : `SẴN SÀNG NGAY (${left}s) →`}</span>
          </button>
          <div className="vs-ready-hint">
            {requireReady
              ? 'Chọn áo cho bạn & đối thủ ở hai bên, sau đó bấm Sẵn sàng (hoặc Enter) để ra sân'
              : `Trận online tự động bắt đầu sau ${left} giây…`}
          </div>
        </div>
      </div>
    </div>
  );
}
