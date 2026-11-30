import {
  ArrowRight,
  ArrowUpRight,
  Copy,
  Move,
  Route,
  WandSparkles,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { buildSlots, FORMATIONS } from '../../shared/formations'
import {
  blockEnd,
  blockStart,
  blockStints,
  fillFairly,
  matchLength,
  matchMinutes,
  moveSpot,
  reshapeBlock,
  setFormation,
  slotOf,
  unavailableIn,
} from '../../shared/plan'
import { ZONE_LABEL, type Block, type Match, type Player } from '../../shared/types'
import { DragGhost } from '../components/DragGhost'
import { Avatar, Ring } from '../components/Graphics'
import { Pitch } from '../components/Pitch'
import { PlayerDrawer } from '../components/PlayerDrawer'
import { Modal, SaveStatus } from '../components/Ui'
import { useDrag } from '../lib/drag'
import { firstName, listNames, nextMatch, shirt, shortDate, weekday } from '../lib/format'
import { go } from '../lib/router'
import { useStore } from '../lib/store'
import { useLineupEditor } from '../lib/useLineupEditor'

const FEELING = { good: '', tired: 'Tired', sore: 'Sore' }

const isCustom = (block: Block) => {
  const standard = buildSlots(block.formation)
  return block.slots.some((s, i) => standard[i]?.x !== s.x || standard[i]?.y !== s.y)
}

export function Planner({ matchId, blockParam }: { matchId?: string; blockParam?: string }) {
  const store = useStore()
  const { data, roster, playersById, seasonMinutes, updateMatch, notify } = store
  const match =
    data.matches.find((m) => m.id === matchId) ?? nextMatch(data.matches) ?? data.matches.at(-1)
  const [picked, setPicked] = useState(0)
  const blockIndex = Math.min(picked, (match?.blocks.length ?? 1) - 1)
  const [showMoves, setShowMoves] = useState(true)
  const [editingSpots, setEditingSpots] = useState(false)
  const [saved, setSaved] = useState(false)
  const [viewing, setViewing] = useState<Player | null>(null)

  useEffect(() => {
    setPicked(Math.max(0, Number(blockParam ?? 1) - 1))
    setEditingSpots(false)
  }, [match?.id, blockParam])

  const editor = useLineupEditor(match, blockIndex)

  const spotDrag = useDrag<string, { x: number; y: number }>({
    resolve: (x, y) => {
      const rect = editor.pitchRef.current!.getBoundingClientRect()
      const clamp = (v: number) => Math.min(1, Math.max(0, v))
      return { x: clamp((x - rect.left) / rect.width), y: clamp((y - rect.top) / rect.height) }
    },
    onDrop: (slotId, { x, y }) => {
      if (!match) return
      if (slotId === 'GK') return notify({ tone: 'bad', text: 'The keeper stays in goal.' })
      const moved = moveSpot(match.blocks[blockIndex], slotId, x, y)
      if (!moved) {
        return notify({ tone: 'bad', text: 'Too close to another spot. Leave room between players.' })
      }
      updateMatch(match.id, (m) => ({
        ...m,
        blocks: m.blocks.map((b, i) => (i === blockIndex ? moved : b)),
      }))
    },
  })

  if (!match) {
    return (
      <section className="page">
        <h1>Game planner</h1>
        <p>No matches yet. Add one from the Home screen.</p>
      </section>
    )
  }

  const block = match.blocks[blockIndex]
  const previous = blockIndex > 0 ? match.blocks[blockIndex - 1] : null
  const readOnly = match.status === 'completed'
  const minutes = matchMinutes(match)
  const length = matchLength(match)
  const onField = Object.keys(block.lineup).length
  const incoming = new Set(
    previous ? Object.values(block.lineup).filter((id) => !slotOf(previous, id)) : [],
  )
  const live = data.matches.find((m) => m.status === 'live')

  // Season minutes plus this plan. A completed game is already in the season total.
  const projected = (id: string) =>
    (seasonMinutes[id] ?? 0) + (readOnly ? 0 : (minutes[id] ?? 0))
  const totals = roster.map((p) => projected(p.id))
  const most = Math.max(1, ...totals)
  const least = totals.length ? Math.min(...totals) : 0
  const squad = [...roster].sort(
    (a, b) => seasonMinutes[b.id] - seasonMinutes[a.id] || a.number - b.number,
  )

  const startMatch = () => {
    if (live && live.id !== match.id) {
      return notify({
        tone: 'bad',
        text: `Finish the live match against ${live.opponent} first.`,
        action: { label: 'Open it', run: () => go(`live/${live.id}`) },
      })
    }
    updateMatch(match.id, (m) => (m.status === 'planned' ? { ...m, status: 'live' } : m))
    go(`live/${match.id}`)
  }

  const idle = roster.filter((p) => !minutes[p.id])
  const asking = roster.filter(
    (p) =>
      p.requestedPosition &&
      !match.blocks.some(
        (b) => b.slots.find((s) => s.id === slotOf(b, p.id))?.label === p.requestedPosition,
      ),
  )
  const hint = [
    idle.length &&
      `${listNames(idle.map((p) => firstName(p)))} ${idle.length === 1 ? 'has' : 'have'} no minutes yet.`,
    asking.length &&
      `${listNames(asking.map((p) => `${firstName(p)} wants ${p.requestedPosition}`))}.`,
  ]
    .filter(Boolean)
    .join(' ')

  const selected = editor.selectedId ? playersById[editor.selectedId] : null
  const change = (fn: (m: Match) => Match) => updateMatch(match.id, fn)

  return (
    <section className="page planner">
      <header className="page-head">
        <div>
          <p className="eyebrow">
            Matchday / {weekday(match.date)} · {match.venue} · {match.kickoff}
          </p>
          <div className="title-line">
            <h1>Game planner</h1>
            <select
              className="match-select"
              aria-label="Match"
              value={match.id}
              onChange={(e) => go(`planner/${e.target.value}`)}
            >
              {data.matches.map((m) => (
                <option key={m.id} value={m.id}>
                  vs {m.opponent} · {shortDate(m.date)}
                  {m.status !== 'planned' ? ` (${m.status})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="actions">
          <SaveStatus />
          {readOnly ? (
            <button type="button" className="button" onClick={() => go(`live/${match.id}`)}>
              Full-time summary
            </button>
          ) : (
            <>
              <button type="button" className="button primary" onClick={() => setSaved(true)}>
                Save plan <ArrowUpRight aria-hidden />
              </button>
              <button type="button" className="button outline" onClick={startMatch}>
                {match.status === 'live' ? 'Resume match' : 'Start match'}
                <ArrowUpRight aria-hidden />
              </button>
            </>
          )}
        </div>
      </header>

      <div className="planner-grid">
        <div className="planner-main">
          <div className="block-tabs" role="tablist" aria-label="Time blocks">
            {match.blocks.map((_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === blockIndex}
                onClick={() => setPicked(i)}
              >
                <b>{String(i + 1).padStart(2, '0')}</b> {blockStart(match, i)}–{blockEnd(match, i)}′
              </button>
            ))}
          </div>

          <div className="panel">
            <div className="pitch-toolbar">
              <h2>Block {blockIndex + 1}</h2>
              <select
                aria-label="Formation"
                value={block.formation}
                disabled={readOnly}
                onChange={(e) => change((m) => setFormation(m, [blockIndex], e.target.value))}
              >
                {(FORMATIONS[block.slots.length] ?? [block.formation]).map((f) => (
                  <option key={f} value={f}>
                    {f.replaceAll('-', '–')}
                  </option>
                ))}
              </select>
              {isCustom(block) && <span className="tag">Custom layout</span>}
              <div className="tools">
                <button
                  type="button"
                  className="tool"
                  aria-pressed={showMoves}
                  onClick={() => setShowMoves(!showMoves)}
                >
                  <Route aria-hidden /> Moves
                </button>
                {!readOnly && (
                  <>
                    <button
                      type="button"
                      className="tool"
                      aria-pressed={editingSpots}
                      onClick={() => {
                        editor.clearSelection()
                        setEditingSpots(!editingSpots)
                      }}
                    >
                      <Move aria-hidden /> Shape
                    </button>
                    <button
                      type="button"
                      className="tool"
                      disabled={!previous}
                      onClick={() =>
                        change((m) => ({
                          ...m,
                          blocks: m.blocks.map((b, i) =>
                            i === blockIndex
                              ? {
                                  ...previous!,
                                  lineup: Object.fromEntries(
                                    Object.entries(previous!.lineup).filter(
                                      ([, id]) => !unavailableIn(m, id, i),
                                    ),
                                  ),
                                }
                              : b,
                          ),
                        }))
                      }
                    >
                      <Copy aria-hidden /> Copy last
                    </button>
                    <button
                      type="button"
                      className="tool"
                      disabled={onField >= block.slots.length}
                      onClick={() =>
                        change((m) => fillFairly(m, roster, blockIndex, seasonMinutes))
                      }
                    >
                      <WandSparkles aria-hidden /> Fill fairly
                    </button>
                  </>
                )}
              </div>
            </div>

            <Pitch
              ref={editor.pitchRef}
              format={block.slots.length > 8 ? 11 : 7}
              block={block}
              players={playersById}
              minutes={minutes}
              matchLength={length}
              selectedId={editor.selectedId}
              hover={editor.hover}
              draggingId={editor.dragging?.payload.playerId}
              shakeId={editor.shakeId}
              incoming={incoming}
              trailsFrom={showMoves ? previous : null}
              movingSpots={
                editingSpots
                  ? spotDrag.dragging
                    ? { slotId: spotDrag.dragging.payload, ...spotDrag.dragging.target }
                    : true
                  : false
              }
              readOnly={readOnly}
              onPlayerDown={editor.startDrag}
              onSpotDown={(e, slotId) => spotDrag.start(e, slotId)}
              onPlayerTap={(id, slot) => !editingSpots && !readOnly && editor.tapPlayer(id, slot)}
              onSpotTap={(slot) => !editingSpots && editor.tapSpot(slot)}
            />

            <div className="pitch-footer">
              {editingSpots ? (
                <>
                  <p>Drag any spot to build your own shape. The keeper stays put.</p>
                  <button
                    type="button"
                    className="button small"
                    onClick={() =>
                      change((m) => ({
                        ...m,
                        blocks: m.blocks.map((b, i) =>
                          i !== blockIndex && b.slots.length === block.slots.length
                            ? reshapeBlock(b, block.formation, block.slots, matchMinutes(m))
                            : b,
                        ),
                      }))
                    }
                  >
                    Use shape in every block
                  </button>
                  <button
                    type="button"
                    className="button small"
                    onClick={() => change((m) => setFormation(m, [blockIndex], block.formation))}
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className="button small primary"
                    onClick={() => setEditingSpots(false)}
                  >
                    Done
                  </button>
                </>
              ) : selected ? (
                <>
                  <p>
                    <b>{selected.name}</b> selected. Tap a spot to move them.
                  </p>
                  {slotOf(block, selected.id) && (
                    <button
                      type="button"
                      className="button small"
                      onClick={() => {
                        editor.bench(selected.id)
                        editor.clearSelection()
                      }}
                    >
                      Take off
                    </button>
                  )}
                  <button type="button" className="button small" onClick={() => setViewing(selected)}>
                    Season
                  </button>
                  <button type="button" className="button small" onClick={editor.clearSelection}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <p>
                    {readOnly
                      ? 'This game is finished. The lineup is a record of what happened.'
                      : 'Drag a player onto a spot. Drag them off the field to remove.'}
                  </p>
                  <b className={onField < block.slots.length ? 'warn' : ''}>
                    {onField} / {block.slots.length} on field
                  </b>
                </>
              )}
            </div>
          </div>

          <p className="next-up">
            <span className="accent">Next up</span>
            <span>{hint || 'Everyone has minutes in this plan.'}</span>
            <span>{match.blockMinutes} min / block</span>
          </p>
        </div>

        <aside className="planner-side">
          <div className="panel fairness">
            <div className="row">
              <h3>Fairness</h3>
              <span>
                <b>{most - least}</b> min spread
              </span>
            </div>
            <div
              className="meter"
              role="meter"
              aria-label="Fairness"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((least / most) * 100)}
            >
              <span style={{ width: `${(least / most) * 100}%` }} />
            </div>
            <p>{readOnly ? 'Season' : 'Projected season'} minutes · closer is fairer</p>
          </div>

          <div className="panel squad" data-drop="bench">
            <div className="row">
              <h2>Squad</h2>
              <span>{roster.length} players</span>
            </div>
            <div className="squad-columns">
              <h3>Total minutes</h3>
              <span>Block {blockIndex + 1}</span>
            </div>
            <ul>
              {squad.map((p) => {
                const spot = block.slots.find((s) => s.id === slotOf(block, p.id))
                const out = unavailableIn(match, p.id, blockIndex)
                const season = seasonMinutes[p.id] ?? 0
                const total = projected(p.id)
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={`squad-row ${editor.selectedId === p.id ? 'selected' : ''} ${
                        spot ? 'on' : ''
                      }`}
                      data-squad={p.id}
                      aria-pressed={editor.selectedId === p.id}
                      onPointerDown={(e) => !readOnly && editor.startDrag(e, p.id, null)}
                      onClick={() => {
                        if (readOnly) setViewing(p)
                        else editor.tapPlayer(p.id, null)
                      }}
                    >
                      <span className="drag-handle">
                        <Ring
                          size={56}
                          value={season / most}
                          extra={(total - season) / most}
                          label={`${total} total minutes`}
                        >
                          <span className="ring-number">{total}</span>
                        </Ring>
                      </span>
                      <span className="mini-avatar">
                        <Avatar player={p} />
                      </span>
                      <span className="who">
                        <span className="player-name">
                          <span className="num">{shirt(p.number)}</span> {p.name}
                          {p.feeling !== 'good' && (
                            <span className={`dot ${p.feeling}`} title={FEELING[p.feeling]}>
                              <span className="sr-only">{FEELING[p.feeling]}</span>
                            </span>
                          )}
                        </span>
                        <span className="pips" aria-label="Blocks in this game">
                          {match.blocks.map((_, i) => {
                            const stint = blockStints(match, i)[p.id]
                            return (
                              <span
                                key={i}
                                className={`pip ${stint?.zone ?? ''} ${
                                  i === blockIndex ? 'current' : ''
                                }`}
                                title={`Block ${i + 1}: ${stint ? ZONE_LABEL[stint.zone] : 'bench'}`}
                              >
                                {stint ? stint.position : '–'}
                              </span>
                            )
                          })}
                          <span
                            className="sub"
                            aria-label={`${minutes[p.id] ?? 0} minutes in this game`}
                          >
                            {readOnly ? '' : '+'}
                            {minutes[p.id] ?? 0}
                          </span>
                        </span>
                      </span>
                      <span className={`status ${out ? 'out' : spot ? 'on' : ''}`}>
                        {out ? (out === 'injury' ? 'Injured' : 'Sent off') : spot ? spot.label : 'Bench'}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <p className="legend">
              <span className="key season">Season</span>
              {!readOnly && <span className="key planned">This plan</span>}
              <span className="key tired">Tired</span>
              <span className="key sore">Sore</span>
            </p>
          </div>
        </aside>
      </div>

      <DragGhost dragging={editor.dragging} />
      {viewing && <PlayerDrawer player={viewing} onClose={() => setViewing(null)} />}
      {saved && (
        <Modal label="Plan saved" onClose={() => setSaved(false)}>
          <p className="eyebrow accent">Plan saved</p>
          <h2>Ready for {match.opponent}.</h2>
          <p>
            Your {match.blocks.length}-block game plan is saved as you go. <SaveStatus />
          </p>
          <button type="button" className="button primary wide" onClick={() => setSaved(false)}>
            Keep planning <ArrowRight aria-hidden />
          </button>
        </Modal>
      )}
    </section>
  )
}
