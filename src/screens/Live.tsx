import {
  ArrowLeft,
  ArrowRight,
  Bandage,
  Check,
  Flag,
  Minus,
  Pause,
  Play,
  Plus,
  RectangleVertical,
  Undo2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  blockEnd,
  blockIndexAt,
  blockStart,
  clockSecondsNow,
  exitEvent,
  matchLength,
  matchMinutes,
  slotOf,
  undoLastEvent,
} from '../../shared/plan'
import type { EventType, Match, Player } from '../../shared/types'
import { DragGhost } from '../components/DragGhost'
import { EventDialog } from '../components/EventDialog'
import { Avatar, Ring } from '../components/Graphics'
import { Pitch } from '../components/Pitch'
import { PlayerDrawer } from '../components/PlayerDrawer'
import { Modal, SaveStatus } from '../components/Ui'
import {
  clockText,
  firstName,
  listNames,
  matchNumber,
  shirt,
  shortDate,
  teamCode,
} from '../lib/format'
import { go } from '../lib/router'
import { useStore } from '../lib/store'
import { useLineupEditor } from '../lib/useLineupEditor'

function useNow(running: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    setNow(Date.now())
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [running])
  // A clock started a moment ago can be ahead of the last tick.
  return Math.max(now, running ? Date.now() : now)
}

/** Keeps the iPad awake on the sideline while the match clock runs. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let cancelled = false
    const request = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (cancelled) void l.release()
          else lock = l
        })
        .catch(() => {})
    const onVisible = () => document.visibilityState === 'visible' && void request()
    void request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [active])
}

function summary(match: Match, players: Record<string, Player>) {
  const minutes = matchMinutes(match)
  const most = Math.max(0, ...Object.values(minutes))
  const leaders = Object.keys(minutes).filter((id) => minutes[id] === most)
  const played =
    leaders.length && leaders.length <= 3
      ? `${listNames(leaders.map((id) => firstName(players[id])))} played ${most} min`
      : `${Object.keys(minutes).length} players got on the field`
  const exits = match.events.map(
    (e) =>
      `${firstName(players[e.playerId])} ${e.type === 'injury' ? 'injured' : 'sent off'} at ${e.minute}′`,
  )
  return [played, ...exits].join(' · ')
}

export function Live({ matchId }: { matchId?: string }) {
  const { data, roster, playersById, updateMatch, notify } = useStore()
  const match = data.matches.find((m) => m.id === matchId)
  const running = Boolean(match?.clockStartedAt) && match?.status === 'live'
  const now = useNow(running)
  const seconds = match ? clockSecondsNow(match, now) : 0
  const clockBlock = match ? blockIndexAt(match, seconds / 60) : 0
  const [picked, setPicked] = useState<number | null>(null)
  const blockIndex = picked ?? clockBlock
  const [pending, setPending] = useState<{ type: EventType; playerId: string; minute: number } | null>(
    null,
  )
  const [deltas, setDeltas] = useState<Record<string, number>>({})
  const [confirmedBlock, setConfirmedBlock] = useState(0)
  const [finishing, setFinishing] = useState(false)
  const [viewing, setViewing] = useState<Player | null>(null)

  const openEvent = (type: EventType, playerId: string) => {
    if (!match) return
    if (exitEvent(match, playerId)) {
      return notify({ tone: 'bad', text: 'That player is already out of this match.' })
    }
    // Viewing a later block means "when that block starts"; otherwise the clock minute.
    const minute =
      blockIndex > clockBlock ? blockStart(match, blockIndex) : Math.floor(seconds / 60)
    setPending({ type, playerId, minute: Math.min(matchLength(match) - 1, minute) })
  }
  const editor = useLineupEditor(match, blockIndex, openEvent)
  useWakeLock(running)

  // Stop the clock at full time.
  useEffect(() => {
    if (match && running && seconds >= matchLength(match) * 60) {
      updateMatch(match.id, (m) => ({
        ...m,
        clockSeconds: matchLength(m) * 60,
        clockStartedAt: null,
      }))
    }
  }, [match, running, seconds, updateMatch])

  useEffect(() => {
    if (!Object.keys(deltas).length) return
    const timer = setTimeout(() => setDeltas({}), 8000)
    return () => clearTimeout(timer)
  }, [deltas])

  if (!match || match.status === 'planned') {
    return (
      <main className="live-empty">
        <h1>No live match</h1>
        <p>Start a match from the game planner.</p>
        <button
          type="button"
          className="button primary"
          onClick={() => go(match ? `planner/${match.id}` : 'planner')}
        >
          Open game planner
        </button>
      </main>
    )
  }

  const code = data.team.code
  const them = teamCode(match.opponent)

  if (match.status === 'completed') {
    return (
      <main className="full-time">
        <div className="live-top">
          <span className="clock">{clockText(match.clockSeconds)}</span>
          <span />
          <span>Full time</span>
        </div>
        <div className="panel result">
          <p>
            Match {matchNumber(data.matches, match)} / {shortDate(match.date)}
          </p>
          <h1>Full time</h1>
          <p className="score">
            {code} {match.scoreFor}–{match.scoreAgainst} {them}
          </p>
          <p>{summary(match, playersById)}</p>
          <button type="button" className="button primary wide" onClick={() => go('season')}>
            View season report <ArrowRight aria-hidden />
          </button>
          <button
            type="button"
            className="button wide"
            onClick={() => {
              const other = data.matches.find((m) => m.status === 'live')
              if (other) {
                return notify({
                  tone: 'bad',
                  text: `Finish the live match against ${other.opponent} first.`,
                })
              }
              updateMatch(match.id, (m) => ({ ...m, status: 'live' }))
            }}
          >
            Reopen match
          </button>
          <SaveStatus />
        </div>
      </main>
    )
  }

  const block = match.blocks[blockIndex]
  const minutes = matchMinutes(match)
  const length = matchLength(match)
  const bench = roster.filter((p) => !slotOf(block, p.id) && !exitEvent(match, p.id))
  const out = match.events.map((e) => ({ event: e, player: playersById[e.playerId] }))
  const selected = editor.selectedId ? playersById[editor.selectedId] : null

  const setClock = (value: number, run = running) =>
    updateMatch(match.id, (m) => ({
      ...m,
      clockSeconds: Math.round(Math.min(length * 60, Math.max(0, value))),
      clockStartedAt: run ? new Date().toISOString() : null,
    }))
  const score = (side: 'scoreFor' | 'scoreAgainst', by: number) =>
    updateMatch(match.id, (m) => ({ ...m, [side]: Math.min(99, Math.max(0, m[side] + by)) }))

  // The substitutions planned at the start of a block.
  const changeBlock = clockBlock > confirmedBlock ? clockBlock : clockBlock + 1
  const upcoming = match.blocks[changeBlock]
  const earlier = match.blocks[changeBlock - 1]
  const coming = upcoming
    ? Object.values(upcoming.lineup).filter((id) => !slotOf(earlier, id))
    : []
  const leaving = upcoming
    ? Object.values(earlier.lineup).filter(
        (id) => !slotOf(upcoming, id) && !exitEvent(match, id),
      )
    : []
  const due = upcoming && changeBlock === clockBlock
  const names = (ids: string[]) =>
    listNames(ids.map((id) => firstName(playersById[id])))

  return (
    <main className="live">
      <header className="live-top">
        <div className="clock-group">
          <span className="clock" role="timer" aria-label="Match clock">
            {clockText(seconds)}
          </span>
          <button
            type="button"
            className="icon-button big primary"
            aria-label={running ? 'Pause clock' : 'Start clock'}
            onClick={() => setClock(seconds, !running)}
          >
            {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Clock back one minute"
            onClick={() => setClock(seconds - 60)}
          >
            <Minus aria-hidden />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Clock forward one minute"
            onClick={() => setClock(seconds + 60)}
          >
            <Plus aria-hidden />
          </button>
        </div>

        <div className="scoreboard">
          <button type="button" aria-label={`Goal for ${code}`} onClick={() => score('scoreFor', 1)}>
            {code}
            <Plus aria-hidden />
          </button>
          <span aria-label="Score">
            {match.scoreFor}–{match.scoreAgainst}
          </span>
          <button
            type="button"
            aria-label={`Goal for ${match.opponent}`}
            onClick={() => score('scoreAgainst', 1)}
          >
            {them}
            <Plus aria-hidden />
          </button>
          {(match.scoreFor > 0 || match.scoreAgainst > 0) && (
            <span className="score-fix">
              <button type="button" disabled={!match.scoreFor} onClick={() => score('scoreFor', -1)}>
                −1 {code}
              </button>
              <button
                type="button"
                disabled={!match.scoreAgainst}
                onClick={() => score('scoreAgainst', -1)}
              >
                −1 {them}
              </button>
            </span>
          )}
        </div>

        <div className="live-meta">
          <SaveStatus />
          <span className="live-badge">{running ? 'Live' : 'Paused'}</span>
          <button type="button" className="button small" onClick={() => go(`planner/${match.id}`)}>
            <ArrowLeft aria-hidden /> Planner
          </button>
          <button type="button" className="button small" onClick={() => setFinishing(true)}>
            <Flag aria-hidden /> Full time
          </button>
        </div>
      </header>

      <div className="block-tabs" role="tablist" aria-label="Time blocks">
        {match.blocks.map((_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === blockIndex}
            onClick={() => setPicked(i === clockBlock ? null : i)}
          >
            <b>{String(i + 1).padStart(2, '0')}</b> {blockStart(match, i)}–{blockEnd(match, i)}′
            {i === clockBlock && <span className="now">Now</span>}
          </button>
        ))}
      </div>

      <div className="live-grid">
        <div className="panel live-pitch">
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
            deltas={deltas}
            incoming={
              new Set(
                blockIndex
                  ? Object.values(block.lineup).filter(
                      (id) => !slotOf(match.blocks[blockIndex - 1], id),
                    )
                  : [],
              )
            }
            onPlayerDown={editor.startDrag}
            onPlayerTap={editor.tapPlayer}
            onSpotTap={editor.tapSpot}
          />
        </div>

        <aside className="live-side">
          {selected ? (
            <div className="panel">
              <p className="eyebrow">Selected</p>
              <h2>{selected.name}</h2>
              <p>{minutes[selected.id] ?? 0} total minutes. Tap a spot to move them.</p>
              {!exitEvent(match, selected.id) && (
                <>
                  <button
                    type="button"
                    className="button danger-button wide"
                    onClick={() => openEvent('injury', selected.id)}
                  >
                    <Bandage aria-hidden /> Injured
                  </button>
                  <button
                    type="button"
                    className="button danger-button wide"
                    onClick={() => openEvent('red_card', selected.id)}
                  >
                    <RectangleVertical aria-hidden /> Red card
                  </button>
                </>
              )}
              {slotOf(block, selected.id) && (
                <button
                  type="button"
                  className="button wide"
                  onClick={() => {
                    editor.bench(selected.id)
                    editor.clearSelection()
                  }}
                >
                  Take off
                </button>
              )}
              <button type="button" className="button wide" onClick={() => setViewing(selected)}>
                Season
              </button>
              <button type="button" className="button wide" onClick={editor.clearSelection}>
                Cancel
              </button>
            </div>
          ) : (
            <div className={`panel next-change ${due ? 'due' : ''}`}>
              {upcoming ? (
                <>
                  <p className="eyebrow">
                    {due ? 'Make this change now' : 'Next change'}
                  </p>
                  <p className="big-time">{clockText(blockStart(match, changeBlock) * 60)}</p>
                  <p>
                    {coming.length || leaving.length ? (
                      <>
                        {coming.length > 0 && `${names(coming)} on. `}
                        {leaving.length > 0 && `${names(leaving)} off.`}
                      </>
                    ) : (
                      'Same players stay on.'
                    )}
                  </p>
                  {due ? (
                    <button
                      type="button"
                      className="button primary wide"
                      onClick={() => {
                        setConfirmedBlock(changeBlock)
                        setPicked(null)
                      }}
                    >
                      Confirm
                    </button>
                  ) : (
                    <>
                      {confirmedBlock === clockBlock && clockBlock > 0 && (
                        <p className="accent">
                          <Check aria-hidden /> Lineup is up to date
                        </p>
                      )}
                      <button
                        type="button"
                        className="button wide"
                        onClick={() => setPicked(changeBlock)}
                      >
                        Preview block {changeBlock + 1}
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <p className="eyebrow">Final block</p>
                  <p className="big-time">{clockText(length * 60)}</p>
                  <p>No more planned changes.</p>
                </>
              )}
            </div>
          )}
          {match.events.length > 0 && (
            <div className="panel">
              <p className="eyebrow">Match events</p>
              <ul className="events">
                {out.map(({ event, player }) => (
                  <li key={event.id}>
                    <b>{event.minute}′</b> {firstName(player)} ·{' '}
                    {event.type === 'injury' ? 'Injury' : 'Red card'}
                    {event.replacementId &&
                      ` · ${firstName(playersById[event.replacementId])} on`}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="button wide"
                onClick={() => {
                  setDeltas({})
                  updateMatch(match.id, undoLastEvent)
                }}
              >
                <Undo2 aria-hidden /> Undo last event
              </button>
            </div>
          )}
        </aside>
      </div>

      <div className="bench-row">
        <section className="panel bench" data-drop="bench" aria-label="Bench">
          <h2>Bench</h2>
          <ul>
            {bench.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={`bench-player ${editor.selectedId === p.id ? 'selected' : ''}`}
                  data-squad={p.id}
                  aria-label={`${p.name}, ${minutes[p.id] ?? 0} total minutes`}
                  onPointerDown={(e) => editor.startDrag(e, p.id, null)}
                  onClick={() => editor.tapPlayer(p.id, null)}
                >
                  <span className="drag-handle">
                    <Ring size={58} value={(minutes[p.id] ?? 0) / length} tone={p.feeling}>
                      <Avatar player={p} />
                    </Ring>
                    {deltas[p.id] ? (
                      <span className={`delta ${deltas[p.id] > 0 ? 'up' : 'down'}`}>
                        {deltas[p.id] > 0 ? '+' : '−'}
                        {Math.abs(deltas[p.id])}
                      </span>
                    ) : null}
                  </span>
                  <span className="marker-name">
                    {shirt(p.number)} {firstName(p)}
                  </span>
                  <span className="marker-minutes">
                    <b>{minutes[p.id] ?? 0}</b> total minutes
                  </span>
                </button>
              </li>
            ))}
            {!bench.length && <li>Everyone available is on the field.</li>}
          </ul>
        </section>

        {(['injury', 'red_card'] as const).map((type) => (
          <section
            key={type}
            className={`drop-zone ${
              editor.dragging?.target.kind === 'zone' && editor.dragging.target.zone === type
                ? 'over'
                : ''
            }`}
            data-drop={type}
            aria-label={type === 'injury' ? 'Injured' : 'Sent off'}
          >
            <h3>
              {type === 'injury' ? <Bandage aria-hidden /> : <RectangleVertical aria-hidden />}
              {type === 'injury' ? 'Injured' : 'Red card'}
            </h3>
            {out.some((o) => o.event.type === type) ? (
              <ul>
                {out
                  .filter((o) => o.event.type === type)
                  .map(({ event, player }) => (
                    <li key={event.id}>
                      <span className="mini-avatar out">
                        <Avatar player={player} />
                      </span>
                      <span>
                        <b>{firstName(player)}</b>
                        <small>{minutes[player.id] ?? 0} total minutes</small>
                        {deltas[player.id] ? (
                          <small className="delta-text">
                            −{Math.abs(deltas[player.id])} min
                          </small>
                        ) : null}
                      </span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p>Drop a player here</p>
            )}
          </section>
        ))}
      </div>

      <DragGhost dragging={editor.dragging} />
      {pending && (
        <EventDialog
          match={match}
          {...pending}
          onClose={() => {
            setPending(null)
            editor.clearSelection()
          }}
          onApplied={setDeltas}
        />
      )}
      {viewing && <PlayerDrawer player={viewing} onClose={() => setViewing(null)} />}
      {finishing && (
        <Modal label="Finish match" onClose={() => setFinishing(false)}>
          <p className="eyebrow accent">Full time</p>
          <h2>Finish this match?</h2>
          <p>
            The lineup as shown across all {match.blocks.length} blocks is added to the season
            report. You can reopen the match if you need to correct it.
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => {
                setFinishing(false)
                updateMatch(match.id, (m) => ({
                  ...m,
                  status: 'completed',
                  clockSeconds: matchLength(m) * 60,
                  clockStartedAt: null,
                }))
              }}
            >
              Finish match
            </button>
            <button type="button" className="button" onClick={() => setFinishing(false)}>
              Keep playing
            </button>
          </div>
        </Modal>
      )}
    </main>
  )
}
