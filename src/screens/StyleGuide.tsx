/** "Hello styles": the style guide's colors, typefaces and icons, on screen. */
import { ArrowLeftRight, Bandage, Camera, CircleUser, Waypoints } from 'lucide-react'

const COLORS = [
  { hex: '#101719', name: 'Night', use: 'App background', dark: false },
  { hex: '#176B45', name: 'Pitch', use: 'Field and success surfaces', dark: false },
  { hex: '#C6FF00', name: 'Volt', use: 'Actions and minutes rings', dark: true },
]

const ICONS = [
  { Icon: ArrowLeftRight, name: 'Swap' },
  { Icon: Bandage, name: 'Injury' },
  { Icon: Waypoints, name: 'Formation' },
  { Icon: Camera, name: 'Camera' },
  { Icon: CircleUser, name: 'Profile' },
]

export function StyleGuide() {
  return (
    <section className="page style-guide">
      <p className="eyebrow accent">Hello styles</p>
      <h1>Style guide</h1>

      <h2>Colors</h2>
      <div className="swatches">
        {COLORS.map((c) => (
          <div
            key={c.hex}
            className="swatch"
            style={{ background: c.hex, color: c.dark ? '#101719' : '#ffffff' }}
          >
            <strong>{c.hex}</strong>
            <span>
              {c.name} · {c.use}
            </span>
          </div>
        ))}
      </div>

      <h2>Typefaces</h2>
      <div className="type-samples">
        <div className="panel">
          <p className="sample-heading">Barlow Condensed</p>
          <p className="sample-player">10 Cameron Scott · 07 Riley Chen</p>
          <p>Used for headings and player names, in weights 600 and 700.</p>
        </div>
        <div className="panel">
          <p className="sample-body">Inter</p>
          <p>
            Used for body text. White or very light gray, never smaller than 16px, so it stays
            readable on a bright sideline.
          </p>
          <p style={{ color: 'var(--soft)' }}>Very light gray, 16px: 0123456789</p>
        </div>
      </div>

      <h2>Icons from Lucide</h2>
      <ul className="icon-samples">
        {ICONS.map(({ Icon, name }) => (
          <li key={name} className="panel">
            <Icon size={40} aria-hidden />
            <span>{name}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
