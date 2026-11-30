import { ArrowRight, X } from 'lucide-react'
import { POSITIONS } from '../../shared/formations'
import { slotOf, swapInto } from '../../shared/plan'
import { ZONES, ZONE_LABEL, type Match, type Player } from '../../shared/types'
import { firstName, nextMatch, shirt, shortDate } from '../lib/format'
import { go } from '../lib/router'
import { useStore } from '../lib/store'
import { Avatar, Ring, ZoneMap } from './Graphics'
import { Modal } from './Ui'

/** Minutes a player could have played across completed games. */
export function usePossibleMinutes() {
  const { data } = useStore()
  return data.matches
    .filter((m) => m.status === 'completed')
    .reduce((sum, m) => sum + m.blocks.length * m.blockMinutes, 0)
}

function useInsight(player: Player) {
  const { data, roster, stats, updateMatch } = useStore()
  const season = stats[player.id]
  const name = firstName(player)
  const next = nextMatch(data.matches)
  const review = {
    label: 'Review in game planner',
    run: () => go(next ? `planner/${next.id}` : 'planner'),
  }
  const wanted = player.requestedPosition

  const alreadyPlanned = next?.blocks.some(
    (b) => b.slots.find((s) => s.id === slotOf(b, player.id))?.label === wanted,
  )

  if (wanted && !alreadyPlanned && next?.status === 'planned') {
    const second = next.blocks.map((_, i) => i).slice(Math.floor(next.blocks.length / 2))
    const targets = second.filter((i) => next.blocks[i].slots.some((s) => s.label === wanted))
    const text = `${name} wants a run at ${POSITIONS[wanted].toLowerCase()}. Try it after halftime.`
    if (targets.length) {
      const range =
        targets.length > 1 ? `blocks ${targets[0] + 1}–${targets.at(-1)! + 1}` : `block ${targets[0] + 1}`
      return {
        text,
        action: {
          label: `Try at ${wanted} for ${range}`,
          run: () => {
            updateMatch(next.id, (match: Match) =>
              targets.reduce((m, i) => {
                const block = m.blocks[i]
                const current = block.slots.find((s) => s.id === slotOf(block, player.id))
                if (current?.label === wanted) return m
                const spot = block.slots.find((s) => s.label === wanted)!
                const result = swapInto(m, i, player.id, spot.id)
                return result.ok ? result.match : m
              }, match),
            )
            go(`planner/${next.id}/${targets[0] + 1}`)
          },
        },
      }
    }
    return { text, action: review }
  }

  const exit = [...data.matches]
    .reverse()
    .find((m) => m.status === 'completed' && m.events.some((e) => e.playerId === player.id))
  const event = exit?.events.find((e) => e.playerId === player.id)
  if (exit && event) {
    const what = event.type === 'injury' ? 'left injured' : 'was sent off'
    return {
      text: `${name} ${what} at ${event.minute}′ against ${exit.opponent}.`,
      action: review,
    }
  }

  const average =
    roster.reduce((sum, p) => sum + stats[p.id].totalMinutes, 0) / Math.max(1, roster.length)
  const behind = Math.round(average - season.totalMinutes)
  return {
    text:
      behind >= 12
        ? `${name} is ${behind} minutes below the team average. Plan extra blocks next game.`
        : `${name}’s playing time is on track with the rest of the team.`,
    action: review,
  }
}

export function PlayerReport({ player, detailed }: { player: Player; detailed?: boolean }) {
  const { stats } = useStore()
  const possible = usePossibleMinutes()
  const season = stats[player.id]
  const share = possible ? season.totalMinutes / possible : 0
  const positions = Object.entries(season.positions).sort((a, b) => b[1].minutes - a[1].minutes)

  return (
    <div className="report">
      <header className="report-head">
        <span className="portrait">
          <Avatar player={player} />
        </span>
        <div>
          <p className="accent">#{shirt(player.number)}</p>
          <h2>{player.name}</h2>
          <p>
            Season to date · {season.matches} {season.matches === 1 ? 'game' : 'games'}
          </p>
        </div>
      </header>

      <div className="report-total">
        <Ring size={120} value={share} label={`${season.totalMinutes} total minutes`}>
          <span className="ring-number">{season.totalMinutes}</span>
        </Ring>
        <div>
          <h3>Total minutes</h3>
          <p>
            {Math.round(share * 100)}% of {possible} possible
          </p>
        </div>
      </div>

      <section>
        <h3>Blocks played by zone</h3>
        <ZoneMap blocks={season.zoneBlocks} />
        <p className="map-caption">
          {ZONES.map((z) => `${ZONE_LABEL[z]} ${season.zoneMinutes[z]} min`).join(' · ')}
        </p>
      </section>

      <section>
        <h3>Positions played</h3>
        {positions.length ? (
          <ul className="chips">
            {positions.map(([label, p]) => (
              <li key={label}>
                <b>{label}</b> {p.blocks} {p.blocks === 1 ? 'block' : 'blocks'} · {p.minutes} min
              </li>
            ))}
          </ul>
        ) : (
          <p>No completed games yet.</p>
        )}
      </section>

      {detailed && season.history.length > 0 && (
        <section>
          <h3>Game by game</h3>
          <ul className="history">
            {season.history.map((h) => (
              <li key={h.matchId}>
                <span>{shortDate(h.date)}</span>
                <span>vs {h.opponent}</span>
                <b>{h.minutes} min</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export function PlayerDrawer({ player, onClose }: { player: Player; onClose: () => void }) {
  const insight = useInsight(player)
  return (
    <Modal label={`${player.name} season`} variant="drawer" onClose={onClose}>
      <div className="drawer-top">
        <p className="eyebrow">Player insight</p>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>
      <PlayerReport player={player} />
      <p className="insight">{insight.text}</p>
      <button
        type="button"
        className="button primary wide spread"
        onClick={() => {
          onClose()
          insight.action.run()
        }}
      >
        {insight.action.label} <ArrowRight aria-hidden />
      </button>
    </Modal>
  )
}
