import { ArrowRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { createBlocks } from '../../shared/plan'
import type { Match } from '../../shared/types'
import { Modal } from '../components/Ui'
import { matchNumber, newId, nextMatch, shortDate, teamCode } from '../lib/format'
import { go } from '../lib/router'
import { useStore } from '../lib/store'

export function Home() {
  const { data, roster } = useStore()
  const { team, matches } = data
  const next = nextMatch(matches)
  const coming = matches.filter((m) => m.status === 'planned' && m !== next)
  const flagged = roster.filter((p) => p.feeling !== 'good')
  const good = roster.length - flagged.length
  const [adding, setAdding] = useState(false)

  return (
    <section className="page home">
      <p className="eyebrow">
        <span className="accent">Hello world</span> · Coach workspace / {team.season}
      </p>
      <h1>Get ready!</h1>

      <div className="home-grid">
        <article className="panel next-match">
          {next ? (
            <>
              <div className="row">
                <p className="eyebrow accent">
                  {next.status === 'live' ? 'Live now' : 'Next match'}
                </p>
                <p className="eyebrow">
                  {next.home ? 'Home' : 'Away'} / Match {matchNumber(matches, next)}
                </p>
              </div>
              <div className="versus">
                <div>
                  <strong>{team.code}</strong>
                  <span>{team.name}</span>
                </div>
                <em>vs</em>
                <div>
                  <strong>{teamCode(next.opponent)}</strong>
                  <span>{next.opponent}</span>
                </div>
              </div>
              <hr />
              <div className="row bottom">
                <div>
                  <p className="when">
                    {shortDate(next.date)} · {next.kickoff}
                  </p>
                  <p>{next.venue}</p>
                </div>
                <button
                  type="button"
                  className="button primary spread big"
                  onClick={() =>
                    go(next.status === 'live' ? `live/${next.id}` : `planner/${next.id}`)
                  }
                >
                  {next.status === 'live' ? 'Resume live match' : 'Open game planner'}
                  <ArrowRight aria-hidden />
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>No upcoming match</h2>
              <button type="button" className="button primary" onClick={() => setAdding(true)}>
                Add a match
              </button>
            </>
          )}
        </article>

        <article className="panel readiness">
          <h2>Before kickoff</h2>
          <p>A quick look at how the team feels.</p>
          <ul>
            {flagged.map((p) => (
              <li key={p.id}>
                <span className={`dot ${p.feeling}`} aria-hidden="true" />
                <span className="player-name">{p.name}</span>
                <span className={`feeling ${p.feeling}`}>
                  {p.feeling === 'tired' ? 'Tired' : 'Sore'}
                </span>
              </li>
            ))}
          </ul>
          <p>
            {flagged.length === 0
              ? 'Everyone is good.'
              : `${good} ${good === 1 ? 'other is' : 'others are'} good.`}
          </p>
          <button type="button" className="link" onClick={() => go('roster')}>
            Review check-ins <ArrowRight aria-hidden />
          </button>
        </article>
      </div>

      <div className="row section-head">
        <div>
          <h2>Coming up</h2>
          <p>Keep the next few games in sight.</p>
        </div>
        <button type="button" className="button" onClick={() => setAdding(true)}>
          <Plus aria-hidden /> Add match
        </button>
      </div>
      <ul className="panel fixtures">
        {coming.map((m) => (
          <li key={m.id}>
            <span>{shortDate(m.date)}</span>
            <span className="opponent">{m.opponent}</span>
            <span>{m.home ? 'Home' : 'Away'}</span>
            <button type="button" className="link" onClick={() => go(`planner/${m.id}`)}>
              Plan <ArrowRight aria-hidden />
            </button>
          </li>
        ))}
        {!coming.length && <li>Nothing else scheduled.</li>}
      </ul>

      {adding && <AddMatch onClose={() => setAdding(false)} />}
    </section>
  )
}

function AddMatch({ onClose }: { onClose: () => void }) {
  const { data, addMatch } = useStore()
  const { team } = data
  const [form, setForm] = useState({
    opponent: '',
    date: '',
    kickoff: '10:00 AM',
    venue: '',
    home: true,
  })
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm({ ...form, [key]: value })

  return (
    <Modal label="Add match" onClose={onClose}>
      <h2>Add a match</h2>
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          const match: Match = {
            ...form,
            opponent: form.opponent.trim(),
            id: newId('match'),
            teamId: team.id,
            status: 'planned',
            scoreFor: 0,
            scoreAgainst: 0,
            blockMinutes: team.blockMinutes,
            blocks: createBlocks(team.formation, team.blockCount),
            events: [],
            clockSeconds: 0,
            clockStartedAt: null,
            version: 1,
          }
          if (await addMatch(match)) {
            onClose()
            go(`planner/${match.id}`)
          } else setBusy(false)
        }}
      >
        <label>
          Opponent
          <input
            required
            maxLength={60}
            pattern=".*\S.*"
            value={form.opponent}
            onChange={(e) => set('opponent', e.target.value)}
          />
        </label>
        <label>
          Date
          <input
            required
            type="date"
            value={form.date}
            onChange={(e) => set('date', e.target.value)}
          />
        </label>
        <label>
          Kickoff
          <input maxLength={20} value={form.kickoff} onChange={(e) => set('kickoff', e.target.value)} />
        </label>
        <label>
          Venue
          <input maxLength={80} value={form.venue} onChange={(e) => set('venue', e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={form.home} onChange={(e) => set('home', e.target.checked)} />
          Home game
        </label>
        <div className="dialog-actions">
          <button type="submit" className="button primary" disabled={busy}>
            Add and plan
          </button>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}
