/** Pick a player, see a short report. The full table lives in Season Report. */
import { useState } from 'react'
import { Avatar, Ring } from '../components/Graphics'
import { PlayerReport, usePossibleMinutes } from '../components/PlayerDrawer'
import { shirt } from '../lib/format'
import { go } from '../lib/router'
import { useStore } from '../lib/store'

export function Players({ playerId }: { playerId?: string }) {
  const { roster, stats } = useStore()
  const possible = usePossibleMinutes()
  const selected = roster.find((p) => p.id === playerId) ?? roster[0]
  const [detailed, setDetailed] = useState(false)

  return (
    <section className="page players">
      <header className="page-head">
        <div>
          <p className="eyebrow">Player view</p>
          <h1>Players</h1>
          <p>Tap a card to see that player’s season.</p>
        </div>
      </header>

      <div className="players-grid">
        <ul className="cards">
          {roster.map((p) => {
            const total = stats[p.id].totalMinutes
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className="card"
                  aria-pressed={p.id === selected?.id}
                  onClick={() => go(`players/${p.id}`)}
                >
                  <span className="card-top">
                    <span className="card-number">{shirt(p.number)}</span>
                    <span className="card-position">{p.position}</span>
                  </span>
                  <Ring
                    size={96}
                    value={possible ? total / possible : 0}
                    label={`${total} total minutes`}
                  >
                    <Avatar player={p} />
                  </Ring>
                  <span className="player-name">{p.name}</span>
                  <span className="card-minutes">
                    <b>{total}</b> total minutes
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        {selected && (
          <aside className="panel player-panel" aria-live="polite">
            <PlayerReport player={selected} detailed={detailed} />
            <button type="button" className="button wide" onClick={() => setDetailed(!detailed)}>
              {detailed ? 'Show less' : 'Show game by game'}
            </button>
          </aside>
        )}
      </div>
    </section>
  )
}
