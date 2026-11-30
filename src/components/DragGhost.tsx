import type { Dragging } from '../lib/drag'
import { firstName } from '../lib/format'
import { useStore } from '../lib/store'
import type { DropTarget, PlayerPayload } from '../lib/useLineupEditor'
import { Avatar } from './Graphics'

export function DragGhost({ dragging }: { dragging: Dragging<PlayerPayload, DropTarget> | null }) {
  const { playersById } = useStore()
  if (!dragging) return null
  const player = playersById[dragging.payload.playerId]
  const { target, x, y } = dragging
  const hint =
    target.kind === 'grass'
      ? 'Not a position'
      : target.kind === 'zone' && target.zone === 'injury'
        ? 'Injured'
        : target.kind === 'zone' && target.zone === 'red_card'
          ? 'Red card'
          : target.kind !== 'spot' && dragging.payload.fromSlot
            ? 'Off the field'
            : null
  return (
    <div className="ghost" style={{ transform: `translate(${x}px, ${y}px)` }} aria-hidden="true">
      <span className="ghost-ring">
        <Avatar player={player} />
      </span>
      <span className={`marker-name ${target.kind === 'grass' ? 'bad' : ''}`}>
        {hint ?? firstName(player)}
      </span>
    </div>
  )
}
