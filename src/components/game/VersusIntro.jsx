import GameIcon from './GameIcon';
import { useEffect, useState } from 'react';
import AthleteStage from './AthleteStage';
import { TierBadge } from './Leaderboard';
import { GearArt } from './ShopPanel';
import { colorDistance } from '../../game/gearUtil';
import { menuAudio } from '../../game/menuAudio';

// Full-screen Arena Pre-Match VS Showcase:
// - Live 3D stadium court + dual athletes with glowing floor rings and instant jersey switching
// - Crisp metallic VS centerpiece with golden flare
// - Symmetrical 4-stat glass comparison dock + radiant Ready CTA
const ROWS = [
  { k: 'power', label: 'Lực đập', icon: 'bolt' },
  { k: 'control', label: 'Kiểm soát', icon: 'target' },
  { k: 'speed', label: 'Tốc độ', icon: 'flame' },
  { k: 'endurance', label: 'Bền sức', icon: 'battery' },
];

const HEX_CLIP = 'polygon(50% 2%, 94% 25%, 94% 75%, 50% 98%, 6% 75%, 6% 25%)';

function VsBadgeAvatar({ src, name, accent = '#34D399', hex = true }) {
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  if (hex) {
    return (
      <div
        className="relative shrink-0 w-11 h-11 p-[2px] flex items-center justify-center"
        style={{
          clipPath: HEX_CLIP,
          background: `linear-gradient(145deg, ${accent}, #94A3B8 60%, rgba(255,255,255,0.28))`,
          filter: `drop-shadow(0 0 8px ${accent}55)`,
        }}
      >
        <div
          className="w-full h-full flex items-center justify-center overflow-hidden"
          style={{
            clipPath: HEX_CLIP,
            background: 'radial-gradient(circle at 35% 30%, #15433b 0%, #091d25 75%, #06121c 100%)',
          }}
        >
          {src ? (
            <img src={src} alt={name} className="w-full h-full object-cover" />
          ) : (
            <span className="font-display text-lg font-black text-emerald-300">{initial}</span>
          )}
        </div>
      </div>
    );
  }
  return (
    <div
      className="relative shrink-0 w-10 h-10 rounded-full p-[2px] flex items-center justify-center"
      style={{
        background: `linear-gradient(145deg, ${accent}, rgba(255,255,255,0.25))`,
        boxShadow: `0 0 10px ${accent}44`,
      }}
    >
      <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center bg-[#0d2a2d]">
        {src ? (
          <img src={src} alt={name} className="w-full h-full object-cover" />
        ) : (
          <span className="font-display text-base font-black text-emerald-200">{initial}</span>
        )}
      </div>
    </div>
  );
}

function StatRow({ row, a, b }) {
  const pctA = Math.max(4, Math.min(100, a));
  const pctB = Math.max(4, Math.min(100, b));
  return (
    <div className="vs-row">
      <span className={`vs-val is-left ${a >= b ? 'is-lead' : ''}`}>{a}</span>
      <div className="vs-bar-track is-left">
        <div
          className="vs-bar-fill is-left"
          style={{ width: `${pctA}%`, opacity: a >= b ? 1 : 0.72 }}
        />
      </div>
      <span className="vs-label">
        <span className="vs-label-ico" aria-hidden="true"><GameIcon name={row.icon} /></span>
        <span>{row.label}</span>
      </span>
      <div className="vs-bar-track is-right">
        <div
          className="vs-bar-fill is-right"
          style={{ width: `${pctB}%`, opacity: b >= a ? 1 : 0.72 }}
        />
      </div>
      <span className={`vs-val is-right ${b >= a ? 'is-lead' : ''}`}>{b}</span>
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
        <span className="vs-kit-title"><GameIcon name="shirt" /> {title}</span>
        {onRandom && shirts.length > 1 && (
          <button
            type="button"
            onClick={onRandom}
            className="vs-kit-rand cursor-pointer"
            title="Chọn ngẫu nhiên áo"
            aria-label="Chọn ngẫu nhiên áo"
          >
            <GameIcon name="dice" /> <span>Ngẫu nhiên</span>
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
          <div className="vs-kit-name" title={activeItem?.name} style={{ color: align === 'left' ? '#6EE7B7' : '#FDE68A' }}>
            {activeItem?.name || 'Áo thi đấu'}
          </div>
        </>
      )}
    </div>
  );
}

function OpponentPicker({ choices, current, isDoubles, onPick, onClose }) {
  const others = choices.filter((p) => p.name !== current);
  return (
    <div className="vs-opp-overlay" onClick={onClose}>
      <div className="vs-opp-panel" role="dialog" aria-modal="true" aria-label="Chọn đối thủ" onClick={(e) => e.stopPropagation()}>
        <div className="vs-opp-head">
          <span className="vs-opp-title">Chọn đối thủ</span>
          <button type="button" className="vs-opp-close cursor-pointer" onClick={onClose} aria-label="Đóng">✕</button>
        </div>
        {isDoubles && <div className="vs-opp-note">Đồng đội của đối thủ được chọn tự động, cùng quốc gia.</div>}
        <div className="vs-opp-grid">
          {choices.map((p) => {
            const active = p.name === current;
            return (
              <button
                key={p.name}
                type="button"
                autoFocus={active}
                aria-pressed={active}
                className={`vs-opp-item cursor-pointer ${active ? 'is-active' : ''}`}
                onClick={() => onPick(p)}
              >
                <span className="vs-opp-flag" aria-hidden="true">{p.flag}</span>
                <span className="vs-opp-name">{p.name}</span>
                {active && <span className="vs-opp-tick" aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>
        {others.length > 0 && (
          <button
            type="button"
            className="vs-opp-random cursor-pointer"
            onClick={() => onPick(others[Math.floor(Math.random() * others.length)])}
          >
            <GameIcon name="dice" /> Ngẫu nhiên
          </button>
        )}
      </div>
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
  opponentChoices = null,
  onChooseOpponent = null,
  onCancel = null,
  onDone,
}) {
  const [left, setLeft] = useState(seconds);
  const canChooseOpp = Boolean(onChooseOpponent && opponentChoices?.length > 1);
  const [picking, setPicking] = useState(false);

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
      if (picking) {
        if (e.code === 'Escape') {
          e.preventDefault();
          setPicking(false);
        }
        return;
      }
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
  }, [onDone, onCancel, picking]);

  useEffect(() => menuAudio.playScene('vs'), []);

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
      {/* Fallback stadium backdrop when WebGL is unavailable */}
      <div className="vs-bg" style={{ '--c0': colors[0], '--c1': colors[1] }} />

      {/* Full-screen 3D Stadium Court + Dual Athletes standing on glowing floor rings */}
      <div className="vs-stage">
        <AthleteStage
          count={2}
          arena
          looks={[looks?.[0], looks?.[1]]}
          names={[me.name, opp.name]}
          colors={[colors[0], colors[1]]}
        />
      </div>

      {/* Subtle cinematic vignette so side cards and bottom dock pop sharply */}
      <div className="vs-vignette" aria-hidden="true" />

      {/* Top Broadcast Header */}
      <div className="vs-top">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="vs-back-btn cursor-pointer"
            title="Quay lại sảnh (Esc)"
          >
            <span aria-hidden="true">‹</span> Quay lại
          </button>
        )}
        <div className="vs-title-wrap">
          <div className="vs-title">{subtitle}</div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {prize && <div className="vs-prize">{prize}</div>}
            {kitClash && (
              <div className="vs-clash-warn">Màu áo 2 bên khá giống nhau</div>
            )}
          </div>
        </div>
      </div>

      {/* Left Broadcast Player Card + User Jersey Selector */}
      <div className="vs-side vs-side-l">
        <div className="vs-player-card is-left">
          <div className="vs-card-bar" style={{ background: 'linear-gradient(90deg, #34D399, #22D3EE, transparent)' }} />
          <div className="flex items-center gap-2.5 w-full min-w-0">
            <VsBadgeAvatar src={me.avatarUrl} name={me.name} accent="#34D399" hex />
            <div className="min-w-0 flex-1">
              <div className="vs-name" title={me.name}>{me.flag || '🇻🇳'} {me.name}</div>
              {isDoubles && partner && (
                <div className="vs-meta" style={{ color: '#7dd3fc', fontWeight: 700 }}>
                  + {partner.name}
                </div>
              )}
              {me.rating != null && (
                <div className="vs-meta mt-0.5">
                  <span className="inline-flex items-center rounded-full bg-black/45 border border-white/14 px-2 py-0.5">
                    <TierBadge rating={me.rating} small />
                  </span>
                  <span className="font-mono font-extrabold text-slate-200">{me.rating}</span>
                </div>
              )}
            </div>
          </div>
          <div className="vs-total text-emerald-300">
            {total(stats[0])}
            <small>{isDoubles ? 'SỨC MẠNH ĐỘI' : 'SỨC MẠNH'}</small>
          </div>
        </div>

        <JerseyPicker
          title={isDoubles ? 'Áo đội bạn' : 'Chọn áo của bạn'}
          shirts={userShirts}
          selectedId={userShirtId}
          accent="#34D399"
          align="left"
          onSelect={onSelectUserShirt}
        />
      </div>

      {/* Right Broadcast Player Card + Bot Jersey Selector */}
      <div className="vs-side vs-side-r">
        <div className="vs-player-card is-right">
          <div className="vs-card-bar" style={{ background: 'linear-gradient(270deg, #FBBF24, #FB7185, transparent)' }} />
          <div className="flex items-center justify-end gap-2.5 w-full min-w-0">
            <div className="min-w-0 flex-1 text-right">
              <div className="vs-name" title={opp.name}>{opp.flag || '🇻🇳'} {opp.name}</div>
              {isDoubles && opp2 && (
                <div className="vs-meta justify-end" style={{ color: '#fda4af', fontWeight: 700 }}>
                  + {opp2.name}
                </div>
              )}
              {canChooseOpp && (
                <button type="button" className="vs-opp-change cursor-pointer" onClick={() => setPicking(true)} aria-haspopup="dialog">
                  Đổi đối thủ
                </button>
              )}
              {!canChooseOpp && opp.rating == null && me.rating != null && (
                <div className="vs-meta justify-end mt-0.5">
                  <span className="inline-flex items-center rounded-full bg-black/45 border border-white/14 px-2 py-0.5 text-[10.5px]">Đối thủ máy</span>
                </div>
              )}
              {opp.rating != null && (
                <div className="vs-meta justify-end mt-0.5">
                  <span className="inline-flex items-center rounded-full bg-black/45 border border-white/14 px-2 py-0.5">
                    <TierBadge rating={opp.rating} small />
                  </span>
                  <span className="font-mono font-extrabold text-slate-200">{opp.rating}</span>
                </div>
              )}
            </div>
            <VsBadgeAvatar src={opp.avatarUrl} name={opp.name} accent="#2DD4BF" hex={false} />
          </div>
          <div className="vs-total text-amber-300">
            {total(stats[1])}
            <small>{isDoubles ? 'SỨC MẠNH ĐỘI' : 'SỨC MẠNH'}</small>
          </div>
        </div>

        <JerseyPicker
          title={onSelectBotShirt ? (isDoubles ? 'Chọn áo đội Bot' : 'Chọn áo Bot') : 'Áo đối thủ'}
          shirts={botShirts}
          selectedId={botShirtId}
          accent="#FBBF24"
          align="right"
          onSelect={onSelectBotShirt}
          onRandom={onSelectBotShirt ? shuffleBotShirt : null}
          readOnlyLabel={!onSelectBotShirt ? 'Trang phục thi đấu của đối thủ' : null}
        />
      </div>

      {/* Unclipped Championship Metallic VS Emblem */}
      <div className="vs-emblem" aria-hidden="true">
        <div className="vs-emblem-halo" />
        <div className="vs-emblem-slash" />
        <div className="vs-vs">VS</div>
      </div>

      {/* Bottom Unified Stat Dock */}
      <div className="vs-bottom">
        {/* Under-Feet Ready Bar: User "SẴN SÀNG" button (left) & Bot auto "ĐÃ SẴN SÀNG" badge (right) */}
        <div className="vs-foot-actions">
          <div className="vs-foot-slot">
            <button
              type="button"
              onClick={() => onDone?.()}
              className="vs-ready-btn cursor-pointer"
            >
              <span className="text-base leading-none"><GameIcon name="shuttle" /></span>
              <span>{requireReady ? 'SẴN SÀNG' : `SẴN SÀNG (${left}s)`}</span>
            </button>
          </div>

          <div className="vs-foot-slot">
            <div className="vs-opp-ready" role="status">
              <span className="vs-opp-ready-dot" aria-hidden="true">✓</span>
              <span>ĐÃ SẴN SÀNG</span>
            </div>
          </div>
        </div>
        <div className="vs-dock">
          <div className="vs-bars">
            {ROWS.map((r) => (
              <StatRow key={r.k} row={r} a={stats[0][r.k]} b={stats[1][r.k]} />
            ))}
          </div>
          <div className="vs-ready-hint">
            {requireReady
              ? canChooseOpp
                ? 'Chọn đối thủ, chọn áo hai bên rồi bấm Sẵn sàng (hoặc Enter) để ra sân'
                : 'Chọn áo hai bên rồi bấm Sẵn sàng (hoặc Enter) để ra sân'
              : `Trận online tự động bắt đầu sau ${left} giây…`}
          </div>
        </div>
      </div>

      {picking && (
        <OpponentPicker
          choices={opponentChoices}
          current={opp.name}
          isDoubles={isDoubles}
          onClose={() => setPicking(false)}
          onPick={(p) => {
            onChooseOpponent(p);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}
