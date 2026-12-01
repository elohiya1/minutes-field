/** Custom-drawn graphics: avatars, minutes rings, the pitch markings and zone maps. */
import type { Player, Zone } from '../../shared/types'
import { ZONE_LABEL, ZONES } from '../../shared/types'
import { initials } from '../lib/format'

/** Stable per-player hue so default avatars are distinct but consistent. */
function hueFor(id: string) {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

export function Avatar({ player }: { player: Player }) {
  return player.photo ? (
    <img className="avatar" src={player.photo} alt="" draggable={false} />
  ) : (
    <span
      className="avatar avatar-default"
      aria-hidden="true"
      style={{ background: `hsl(${hueFor(player.id)} 45% 28%)` }}
    >
      <svg viewBox="0 0 40 40" className="avatar-figure">
        <circle cx="20" cy="15" r="7" />
        <path d="M6 40c0-9 6-14 14-14s14 5 14 14z" />
      </svg>
      <span className="avatar-initials">{initials(player.name)}</span>
    </span>
  )
}

interface RingProps {
  size: number
  /** Main arc, 0–1. */
  value: number
  /** Extra arc drawn after the main one, e.g. minutes planned on top of the season. */
  extra?: number
  tone?: 'good' | 'tired' | 'sore' | 'out'
  label?: string
  children?: React.ReactNode
}

export function Ring({ size, value, extra = 0, tone = 'good', label, children }: RingProps) {
  const stroke = Math.max(4, Math.round(size / 13))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const main = Math.min(1, Math.max(0, value))
  const more = Math.min(1 - main, Math.max(0, extra))
  const arc = (length: number, start: number) => ({
    strokeDasharray: `${length * c} ${c}`,
    strokeDashoffset: -start * c,
    opacity: length > 0.001 ? 1 : 0,
  })
  return (
    <span
      className={`ring ring-${tone}`}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`} fill="none" strokeWidth={stroke}>
          <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} />
          <circle className="ring-main" cx={size / 2} cy={size / 2} r={r} style={arc(main, 0)} />
          <circle className="ring-extra" cx={size / 2} cy={size / 2} r={r} style={arc(more, main)} />
        </g>
      </svg>
      <span className="ring-center">{children}</span>
    </span>
  )
}

/**
 * Field markings, stretched to fit. Shapes that must stay round are separate HTML
 * elements so they keep their proportions at any size.
 */
export function FieldMarkings({ format }: { format: 7 | 11 }) {
  // Small-sided fields have relatively smaller boxes and a smaller centre circle.
  const box = format === 11 ? { w: 15.5, h: 58 } : { w: 17, h: 54 }
  const goalArea = format === 11 ? { w: 5.5, h: 28 } : { w: 6.5, h: 26 }
  return (
    <div className="markings" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {Array.from({ length: 8 }, (_, i) => (
          <rect
            key={i}
            className={i % 2 ? 'stripe light' : 'stripe'}
            x={i * 12.5}
            y="0"
            width="12.5"
            height="100"
          />
        ))}
        <g className="lines">
          <rect x="2" y="3.5" width="96" height="93" />
          <line x1="50" y1="3.5" x2="50" y2="96.5" />
          {[false, true].map((right) => (
            <g key={String(right)} transform={right ? 'translate(100 0) scale(-1 1)' : undefined}>
              <rect x="2" y={50 - box.h / 2} width={box.w} height={box.h} />
              <rect x="2" y={50 - goalArea.h / 2} width={goalArea.w} height={goalArea.h} />
              <rect x="0.5" y="43" width="1.5" height="14" />
            </g>
          ))}
        </g>
      </svg>
      <span className={`centre-circle format-${format}`} />
      <span className="centre-dot" />
    </div>
  )
}

/** Pitch thirds shaded by how much of a player's season was spent in each. */
export function ZoneMap({ blocks }: { blocks: Record<Zone, number> }) {
  const total = ZONES.reduce((sum, z) => sum + blocks[z], 0)
  return (
    <div
      className="zone-map"
      role="img"
      aria-label={ZONES.map((z) => `${ZONE_LABEL[z]}: ${blocks[z]} blocks`).join(', ')}
    >
      {ZONES.map((zone) => {
        const share = total ? blocks[zone] / total : 0
        return (
          <div
            key={zone}
            className="zone"
            style={{
              background: `color-mix(in srgb, var(--lime) ${Math.round(share * 48)}%, #12291f)`,
            }}
          >
            <strong>{blocks[zone]}</strong>
            <span>{blocks[zone] === 1 ? 'block' : 'blocks'}</span>
            <em>{ZONE_LABEL[zone]}</em>
          </div>
        )
      })}
    </div>
  )
}

/** One bar split by blocks in defense, midfield and attack. */
export function ZoneBar({ blocks }: { blocks: Record<Zone, number> }) {
  return (
    <div className="zone-bar-wrap">
      <div className="zone-bar" aria-hidden="true">
        {ZONES.map(
          (z) => blocks[z] > 0 && <span key={z} className={z} style={{ flexGrow: blocks[z] }} />,
        )}
      </div>
      <div className="zone-counts">
        {ZONES.map((z) => (
          <span key={z} className={z} aria-label={`${ZONE_LABEL[z]} ${blocks[z]} blocks`}>
            {ZONE_LABEL[z].slice(0, 3)} <b>{blocks[z]}</b>
          </span>
        ))}
      </div>
    </div>
  )
}
