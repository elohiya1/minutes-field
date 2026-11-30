import { forwardRef, type PointerEvent } from 'react'
import { slotOf } from '../../shared/plan'
import type { Block, Format, Player, Slot } from '../../shared/types'
import { firstName, shirt } from '../lib/format'
import { Avatar, FieldMarkings, Ring } from './Graphics'

export interface PitchProps {
  format: Format
  block: Block
  players: Record<string, Player>
  /** Total minutes per player across this match. */
  minutes: Record<string, number>
  matchLength: number
  selectedId?: string | null
  /** The spot under a dragged player, and whether it can take them. */
  hover?: { slotId: string; ok: boolean } | null
  draggingId?: string | null
  shakeId?: string | null
  /** Players who were not on the field in the previous block. */
  incoming?: Set<string>
  /** Minute changes to flash after the plan reflows. */
  deltas?: Record<string, number>
  /** The block to draw movement trails from. */
  trailsFrom?: Block | null
  /** Custom layout mode: spots themselves are draggable. */
  movingSpots?: { slotId: string; x: number; y: number } | true | false
  readOnly?: boolean
  onPlayerDown?: (event: PointerEvent, playerId: string, slotId: string) => void
  onSpotDown?: (event: PointerEvent, slotId: string) => void
  onPlayerTap?: (playerId: string, slotId: string) => void
  onSpotTap?: (slotId: string) => void
}

/**
 * The field. Spots are positioned inside an inset "play area" so markers and their
 * labels always stay on the grass; the ref points at that area for hit-testing.
 */
export const Pitch = forwardRef<HTMLDivElement, PitchProps>(function Pitch(props, ref) {
  const { block, players, minutes, matchLength, movingSpots = false } = props
  const place = (slot: Slot) => {
    const moved =
      typeof movingSpots === 'object' && movingSpots.slotId === slot.id ? movingSpots : slot
    return { left: `${moved.x * 100}%`, top: `${moved.y * 100}%` }
  }
  const playerSlots = block.slots
    .filter((s) => block.lineup[s.id] && players[block.lineup[s.id]])
    // A stable order keeps each marker's DOM node, so it glides to its new spot.
    .sort((a, b) => block.lineup[a.id].localeCompare(block.lineup[b.id]))

  const trails = props.trailsFrom
    ? playerSlots.flatMap((slot) => {
        const previous = props.trailsFrom!
        const id = block.lineup[slot.id]
        const old = previous.slots.find((s) => s.id === slotOf(previous, id))
        return old && Math.hypot(old.x - slot.x, old.y - slot.y) > 0.03
          ? [{ id, from: old, to: slot }]
          : []
      })
    : []

  return (
    <div
      className={`pitch pitch-${props.format} ${movingSpots ? 'editing' : ''}`}
      data-pitch=""
    >
      <FieldMarkings format={props.format} />
      <div className="play-area" ref={ref}>
        {trails.length > 0 && (
          <svg className="trails" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {trails.map((t) => (
              <g key={t.id}>
                <line
                  x1={t.from.x * 100}
                  y1={t.from.y * 100}
                  x2={t.to.x * 100}
                  y2={t.to.y * 100}
                />
                <line
                  className="trail-start"
                  x1={t.from.x * 100}
                  y1={t.from.y * 100}
                  x2={t.from.x * 100}
                  y2={t.from.y * 100}
                />
              </g>
            ))}
          </svg>
        )}

        {block.slots.map((slot) => {
          const occupied = Boolean(block.lineup[slot.id])
          if (occupied) return null
          const hover = props.hover?.slotId === slot.id
          return (
            <button
              key={slot.id}
              type="button"
              className={`marker empty ${hover ? 'target-ok' : ''} ${
                props.selectedId ? 'invite' : ''
              }`}
              style={place(slot)}
              data-slot={slot.id}
              disabled={props.readOnly}
              aria-label={`Open ${slot.label} spot`}
              onPointerDown={(e) => movingSpots && props.onSpotDown?.(e, slot.id)}
              onClick={() => props.onSpotTap?.(slot.id)}
            >
              <span className="spot-circle">{slot.label}</span>
              <span className="marker-minutes">Open</span>
            </button>
          )
        })}

        {playerSlots.map((slot) => {
          const id = block.lineup[slot.id]
          const player = players[id]
          const total = minutes[id] ?? 0
          const delta = props.deltas?.[id]
          const hover = props.hover?.slotId === slot.id
          const classes = [
            'marker',
            props.selectedId === id && 'selected',
            props.draggingId === id && 'lifted',
            props.shakeId === id && 'shake',
            props.incoming?.has(id) && 'incoming',
            hover && (props.hover!.ok ? 'target-ok' : 'target-bad'),
          ]
          return (
            <button
              key={id}
              type="button"
              className={classes.filter(Boolean).join(' ')}
              style={place(slot)}
              data-slot={slot.id}
              data-player={id}
              aria-label={`${player.name}, ${slot.label}, ${total} total minutes`}
              onPointerDown={(e) => {
                if (props.readOnly) return
                if (movingSpots) props.onSpotDown?.(e, slot.id)
                else props.onPlayerDown?.(e, id, slot.id)
              }}
              onClick={() => props.onPlayerTap?.(id, slot.id)}
            >
              <span className="marker-ring">
                <Ring
                  size={props.format === 11 ? 48 : 58}
                  value={total / matchLength}
                  tone={player.feeling}
                >
                  <Avatar player={player} />
                </Ring>
                <span className="badge position">{slot.label}</span>
                <span className="badge number">{shirt(player.number)}</span>
                {props.incoming?.has(id) && <span className="badge in">IN</span>}
                {delta ? (
                  <span className={`delta ${delta > 0 ? 'up' : 'down'}`}>
                    {delta > 0 ? '+' : '−'}
                    {Math.abs(delta)}
                  </span>
                ) : null}
              </span>
              <span className="marker-name">{firstName(player)}</span>
              <span className="marker-minutes">
                <b>{total}</b> total minutes
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
})
