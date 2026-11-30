/**
 * The shared "move players around" behaviour of the planner and the live match:
 * drag or tap, snap to spots, refuse anything the plan rules don't allow.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { placePlayer, removeFromBlock, slotOf, snapSlot, swapInto, unavailableIn } from '../../shared/plan'
import type { EventType, Match } from '../../shared/types'
import { useDrag } from './drag'
import { firstName } from './format'
import { useStore } from './store'

/** How close (px) a drop must be to a spot to snap onto it. */
const SNAP_RADIUS = 72

export interface PlayerPayload {
  playerId: string
  fromSlot: string | null
}

export type DropTarget =
  | { kind: 'spot'; slotId: string }
  | { kind: 'grass' }
  | { kind: 'zone'; zone: 'bench' | EventType }
  | { kind: 'outside' }

export function useLineupEditor(
  match: Match | undefined,
  blockIndex: number,
  onEvent?: (type: EventType, playerId: string) => void,
) {
  const { playersById, updateMatch, notify } = useStore()
  const pitchRef = useRef<HTMLDivElement>(null)
  const [selectedId, setSelected] = useState<string | null>(null)
  const [shakeId, setShake] = useState<string | null>(null)

  useEffect(() => setSelected(null), [match?.id, blockIndex])
  useEffect(() => {
    if (!shakeId) return
    const timer = setTimeout(() => setShake(null), 600)
    return () => clearTimeout(timer)
  }, [shakeId])

  const name = (id: string) => firstName(playersById[id])

  const place = (playerId: string, slotId: string) => {
    if (!match) return
    const result = placePlayer(match, blockIndex, playerId, slotId)
    if (result.ok) {
      updateMatch(match.id, () => result.match)
      return
    }
    if (result.reason === 'occupied') {
      const occupant = result.occupantId!
      const label = match.blocks[blockIndex].slots.find((s) => s.id === slotId)!.label
      const onField = slotOf(match.blocks[blockIndex], playerId) !== null
      setShake(occupant)
      notify({
        tone: 'bad',
        text: `${name(occupant)} already has ${label}. One player per spot.`,
        action: {
          label: onField ? 'Swap them' : `Replace ${name(occupant)}`,
          run: () =>
            updateMatch(match.id, (m) => {
              const swapped = swapInto(m, blockIndex, playerId, slotId)
              return swapped.ok ? swapped.match : m
            }),
        },
      })
      return
    }
    notify({
      tone: 'bad',
      text:
        result.reason === 'injury'
          ? `${name(playerId)} is injured and can’t come back into this match.`
          : result.reason === 'red_card'
            ? `${name(playerId)} was sent off and can’t come back into this match.`
            : 'That spot isn’t part of this formation.',
    })
  }

  const bench = (playerId: string) => {
    if (!match || !slotOf(match.blocks[blockIndex], playerId)) return
    const before = match.blocks[blockIndex]
    updateMatch(match.id, (m) => removeFromBlock(m, blockIndex, playerId))
    notify({
      tone: 'good',
      text: `${name(playerId)} is off the field for block ${blockIndex + 1}.`,
      action: {
        label: 'Undo',
        run: () =>
          updateMatch(match.id, (m) => ({
            ...m,
            blocks: m.blocks.map((b, i) => (i === blockIndex ? before : b)),
          })),
      },
    })
  }

  const resolve = useCallback((x: number, y: number): DropTarget => {
    const area = pitchRef.current
    const field = area?.parentElement?.getBoundingClientRect()
    if (area && field && x >= field.left && x <= field.right && y >= field.top && y <= field.bottom) {
      const rect = area.getBoundingClientRect()
      const slots = [...area.querySelectorAll<HTMLElement>('[data-slot]')].map((el) => ({
        id: el.dataset.slot!,
        label: '',
        zone: 'midfield' as const,
        x: parseFloat(el.style.left) / 100,
        y: parseFloat(el.style.top) / 100,
      }))
      const slot = snapSlot(slots, { x: x - rect.left, y: y - rect.top }, rect, SNAP_RADIUS)
      return slot ? { kind: 'spot', slotId: slot.id } : { kind: 'grass' }
    }
    // Look through anything floating on top, such as a message, to the zone beneath.
    const zone = document
      .elementsFromPoint(x, y)
      .map((el) => el.closest<HTMLElement>('[data-drop]'))
      .find(Boolean)?.dataset.drop
    return zone ? { kind: 'zone', zone: zone as 'bench' | EventType } : { kind: 'outside' }
  }, [])

  const drag = useDrag<PlayerPayload, DropTarget>({
    resolve,
    onDrop: ({ playerId, fromSlot }, target) => {
      setSelected(null)
      if (!match) return
      if (target.kind === 'spot') return place(playerId, target.slotId)
      if (target.kind === 'grass') {
        return notify({
          tone: 'bad',
          text: 'That isn’t a position. Drop the player onto a spot.',
        })
      }
      if (target.kind === 'zone' && target.zone !== 'bench') {
        return onEvent?.(target.zone, playerId)
      }
      // Anywhere off the field takes an on-field player off.
      if (fromSlot) bench(playerId)
    },
  })

  const { dragging } = drag
  let hover: { slotId: string; ok: boolean } | null = null
  if (match && dragging?.target.kind === 'spot') {
    const { slotId } = dragging.target
    const occupant = match.blocks[blockIndex].lineup[slotId]
    hover = {
      slotId,
      ok:
        (!occupant || occupant === dragging.payload.playerId) &&
        !unavailableIn(match, dragging.payload.playerId, blockIndex),
    }
  }

  return {
    pitchRef,
    dragging,
    hover,
    selectedId,
    shakeId,
    bench,
    clearSelection: () => setSelected(null),
    startDrag: (event: PointerEvent, playerId: string, fromSlot: string | null) =>
      drag.start(event, { playerId, fromSlot }),
    /** Tap-to-move, for anyone who would rather not drag. */
    tapPlayer: (playerId: string, slotId: string | null) => {
      if (drag.wasDragged()) return
      if (selectedId && selectedId !== playerId && slotId) {
        place(selectedId, slotId)
        setSelected(null)
      } else setSelected(selectedId === playerId ? null : playerId)
    },
    tapSpot: (slotId: string) => {
      if (drag.wasDragged() || !selectedId) return
      place(selectedId, slotId)
      setSelected(null)
    },
  }
}
