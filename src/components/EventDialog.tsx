/** Confirms an injury or red card, previewing how everyone's minutes change. */
import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { FORMATIONS, buildSlots } from '../../shared/formations'
import {
  applyEvent,
  blockIndexAt,
  matchLength,
  matchMinutes,
  replacementCandidates,
  slotOf,
} from '../../shared/plan'
import type { EventType, Match } from '../../shared/types'
import { firstName, newId } from '../lib/format'
import { useStore } from '../lib/store'
import { Avatar } from './Graphics'
import { Modal } from './Ui'

interface Props {
  match: Match
  type: EventType
  playerId: string
  minute: number
  onClose: () => void
  onApplied: (deltas: Record<string, number>) => void
}

function MiniShape({ formation }: { formation: string }) {
  return (
    <span className="mini-pitch" aria-hidden="true">
      {buildSlots(formation).map((s) => (
        <i key={s.id} style={{ left: `${s.x * 100}%`, top: `${8 + s.y * 84}%` }} />
      ))}
    </span>
  )
}

export function EventDialog({ match, type, playerId, onClose, onApplied, ...props }: Props) {
  const { roster, playersById, seasonMinutes, updateMatch, notify } = useStore()
  const lastEvent = Math.max(0, ...match.events.map((e) => e.minute))
  const maxMinute = matchLength(match) - 1
  const [minute, setMinute] = useState(Math.min(maxMinute, Math.max(lastEvent, props.minute)))
  const [chosen, setChosen] = useState<string | null>(null)
  const player = playersById[playerId]
  const name = firstName(player)

  const block = match.blocks[blockIndexAt(match, minute)]
  const size = block.slots.length - 1
  const shrinks = type === 'red_card' && slotOf(block, playerId) !== null && !!FORMATIONS[size]
  const [shape, setShape] = useState('')
  const formation = FORMATIONS[size]?.includes(shape) ? shape : FORMATIONS[size]?.[0]

  const candidates =
    type === 'injury'
      ? replacementCandidates(match, roster, playerId, minute, seasonMinutes)
      : []
  const replacementId = candidates.some((c) => c.player.id === chosen)
    ? chosen
    : (candidates[0]?.player.id ?? null)

  const result = applyEvent(
    match,
    roster,
    { id: newId('event'), type, playerId, minute, replacementId, formation },
    seasonMinutes,
  )
  const before = matchMinutes(match)
  const after = result.ok ? matchMinutes(result.match) : before
  const changed = roster.filter((p) => (before[p.id] ?? 0) !== (after[p.id] ?? 0))
  const spotsAffected = result.ok && result.changes.length > 0

  const confirm = () => {
    if (!result.ok) return
    updateMatch(match.id, () => result.match)
    onApplied(
      Object.fromEntries(changed.map((p) => [p.id, (after[p.id] ?? 0) - (before[p.id] ?? 0)])),
    )
    notify({ tone: 'good', text: 'Plan updated. Everyone’s total minutes are recalculated.' })
    onClose()
  }

  return (
    <Modal label={`${player.name}: ${type === 'injury' ? 'injury' : 'red card'}`} onClose={onClose}>
      <p className="eyebrow danger">
        {player.name} · {type === 'injury' ? 'Injured' : 'Red card'}
      </p>
      <h2>Update the rest of the plan?</h2>

      <div className="stepper" role="group" aria-label="Minute it happened">
        <span>Minute</span>
        <button
          type="button"
          className="icon-button"
          aria-label="One minute earlier"
          disabled={minute <= lastEvent}
          onClick={() => setMinute(minute - 1)}
        >
          <Minus aria-hidden />
        </button>
        <input
          type="number"
          inputMode="numeric"
          aria-label="Minute"
          min={lastEvent}
          max={maxMinute}
          value={minute}
          onChange={(e) =>
            setMinute(Math.min(maxMinute, Math.max(0, Math.round(Number(e.target.value)))))
          }
        />
        <button
          type="button"
          className="icon-button"
          aria-label="One minute later"
          disabled={minute >= maxMinute}
          onClick={() => setMinute(minute + 1)}
        >
          <Plus aria-hidden />
        </button>
      </div>

      {type === 'injury' && candidates.length > 0 && spotsAffected && (
        <fieldset className="choices">
          <legend>Who takes {name}’s spot?</legend>
          {candidates.map((c) => (
            <button
              key={c.player.id}
              type="button"
              className="choice"
              aria-pressed={c.player.id === replacementId}
              onClick={() => setChosen(c.player.id)}
            >
              <span className="mini-avatar">
                <Avatar player={c.player} />
              </span>
              <span>
                <b>{firstName(c.player)}</b>
                <small>
                  {c.player.position} · {c.matchMinutes} min planned
                  {c.freeBlocks < c.affectedBlocks
                    ? ` · free for ${c.freeBlocks} of ${c.affectedBlocks} blocks`
                    : ''}
                </small>
              </span>
            </button>
          ))}
        </fieldset>
      )}
      {type === 'injury' && candidates.length === 0 && spotsAffected && (
        <p>No one is free on the bench, so the team will play a player short.</p>
      )}

      {shrinks && (
        <fieldset className="choices shapes">
          <legend>You play with {size}. Choose the shape.</legend>
          {FORMATIONS[size].map((f) => (
            <button
              key={f}
              type="button"
              className="choice shape"
              aria-pressed={f === formation}
              onClick={() => setShape(f)}
            >
              <MiniShape formation={f} />
              <b>{f.replaceAll('-', '–')}</b>
            </button>
          ))}
        </fieldset>
      )}

      {result.ok && result.changes.length > 0 && (
        <ul className="cover" aria-label="Block by block">
          {result.changes.map((c) => (
            <li key={c.blockIndex}>
              <b>Block {c.blockIndex + 1}</b> · {c.position}:{' '}
              {c.inId ? `${firstName(playersById[c.inId])} comes in` : 'left open'}
            </li>
          ))}
        </ul>
      )}

      {result.ok ? (
        <div className="preview">
          <h3>Total minutes in this game</h3>
          {changed.length ? (
            <ul>
              {changed.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  <span>
                    {before[p.id] ?? 0} → <b>{after[p.id] ?? 0}</b>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>No minutes change. {name} will be unavailable from now on.</p>
          )}
        </div>
      ) : (
        <p role="alert" className="danger">
          {result.message}
        </p>
      )}

      <div className="dialog-actions">
        <button type="button" className="button primary" disabled={!result.ok} onClick={confirm}>
          Update plan
        </button>
        <button type="button" className="button" onClick={onClose}>
          Keep current plan
        </button>
      </div>
    </Modal>
  )
}
