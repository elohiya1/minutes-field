import { ArrowUpRight, Printer } from 'lucide-react'
import { useState } from 'react'
import { blockEnd, blockStart, blockStints, matchMinutes } from '../../shared/plan'
import { ZONE_LABEL, type Match, type Player } from '../../shared/types'
import { Avatar, Ring, ZoneBar } from '../components/Graphics'
import { PlayerDrawer, usePossibleMinutes } from '../components/PlayerDrawer'
import { Modal } from '../components/Ui'
import { shirt, shortDate } from '../lib/format'
import { useStore } from '../lib/store'

export function Season() {
  const { data, stats } = useStore()
  const possible = usePossibleMinutes()
  const games = data.matches.filter((m) => m.status === 'completed')
  const minutes = new Map(games.map((m) => [m.id, matchMinutes(m)]))
  // Players who have left stay listed if they played.
  const players = data.players
    .filter((p) => !p.archived || stats[p.id].totalMinutes > 0)
    .sort((a, b) => stats[b.id].totalMinutes - stats[a.id].totalMinutes || a.number - b.number)
  const current = players.filter((p) => !p.archived)
  const totals = current.map((p) => stats[p.id].totalMinutes)
  const sum = players.reduce((s, p) => s + stats[p.id].totalMinutes, 0)
  const average = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0
  const gap = totals.length ? Math.max(...totals) - Math.min(...totals) : 0
  const headline = `${sum.toLocaleString('en-US')} total minutes · ${
    Math.round(average * 10) / 10
  } average per player · Gap ${gap} minutes`

  const [viewing, setViewing] = useState<Player | null>(null)
  const [cell, setCell] = useState<{ player: Player; match: Match } | null>(null)
  const [sharing, setSharing] = useState(false)
  const last = games.at(-1)

  return (
    <section className="page season">
      <header className="page-head">
        <div>
          <p className="eyebrow">
            Playing-time report /{' '}
            {last ? `Through ${shortDate(last.date)}` : data.team.season}
          </p>
          <h1>Season report</h1>
          <p className="headline">{headline}</p>
        </div>
        <div className="actions no-print">
          <button type="button" className="button primary big spread" onClick={() => setSharing(true)}>
            Share with parents <ArrowUpRight aria-hidden />
          </button>
        </div>
      </header>

      {games.length === 0 ? (
        <p className="panel empty">Finish a match and it will appear here.</p>
      ) : (
        <div className="panel table-wrap">
          <table className="season-table">
            <caption className="sr-only">Minutes played by each player in each game</caption>
            <thead>
              <tr>
                <th className="sticky">Player</th>
                {games.map((m) => (
                  <th key={m.id}>
                    {shortDate(m.date)}
                    <small>minutes</small>
                  </th>
                ))}
                <th>Total minutes</th>
                <th>Blocks by zone</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => {
                const s = stats[p.id]
                return (
                  <tr key={p.id}>
                    <th className="sticky" scope="row">
                      <button type="button" className="player-cell" onClick={() => setViewing(p)}>
                        <span className="num">{shirt(p.number)}</span>
                        <span className="mini-avatar">
                          <Avatar player={p} />
                        </span>
                        <span className="player-name">{p.name}</span>
                      </button>
                    </th>
                    {games.map((m) => {
                      const played = minutes.get(m.id)![p.id] ?? 0
                      const share = played / (m.blocks.length * m.blockMinutes)
                      const exit = m.events.some((e) => e.playerId === p.id)
                      return (
                        <td key={m.id}>
                          <button
                            type="button"
                            className={`minutes-cell ${exit ? 'exit' : ''}`}
                            style={exit ? undefined : { ['--share' as string]: share }}
                            aria-label={`${p.name}, ${shortDate(m.date)}: ${played} minutes`}
                            onClick={() => setCell({ player: p, match: m })}
                          >
                            {played}
                          </button>
                        </td>
                      )
                    })}
                    <td>
                      <button type="button" className="total-cell" onClick={() => setViewing(p)}>
                        <Ring size={44} value={possible ? s.totalMinutes / possible : 0} />
                        <span>
                          <b>{s.totalMinutes}</b>
                          <small>total min</small>
                        </span>
                      </button>
                    </td>
                    <td>
                      <ZoneBar blocks={s.zoneBlocks} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="note">
        Tap a game to see positions played. Tap a player for their season story.
      </p>

      {viewing && <PlayerDrawer player={viewing} onClose={() => setViewing(null)} />}

      {cell && (
        <Modal label="Game detail" onClose={() => setCell(null)}>
          <p className="eyebrow accent">
            vs {cell.match.opponent} · {shortDate(cell.match.date)}
          </p>
          <h2>{cell.player.name}</h2>
          <p>
            <b>{minutes.get(cell.match.id)![cell.player.id] ?? 0} total minutes</b> in this game
          </p>
          <ul className="history">
            {cell.match.blocks.map((_, i) => {
              const stint = blockStints(cell.match, i)[cell.player.id]
              return (
                <li key={i}>
                  <span>
                    {blockStart(cell.match, i)}–{blockEnd(cell.match, i)}′
                  </span>
                  <span>
                    {stint ? `${stint.position} · ${ZONE_LABEL[stint.zone]}` : 'On the bench'}
                  </span>
                  <b>{stint?.minutes ?? 0} min</b>
                </li>
              )
            })}
          </ul>
          <button type="button" className="button primary wide" onClick={() => setCell(null)}>
            Back to report
          </button>
        </Modal>
      )}

      {sharing && (
        <Modal label="Share with parents" onClose={() => setSharing(false)}>
          <p className="eyebrow accent">Parent view / {data.team.season}</p>
          <h2>Share with parents</h2>
          <h3 className="team-title">{data.team.name}</h3>
          <p className="headline">{headline}</p>
          <p>
            A read-only overview of playing time and positions. Player readiness check-ins stay with
            the coaching team.
          </p>
          <button
            type="button"
            className="button primary wide"
            onClick={() => {
              setSharing(false)
              // Let the dialog close so it isn't part of the printout.
              setTimeout(() => window.print(), 150)
            }}
          >
            <Printer aria-hidden /> Print or save as PDF
          </button>
          <button type="button" className="button wide" onClick={() => setSharing(false)}>
            Back to report
          </button>
        </Modal>
      )}
    </section>
  )
}
