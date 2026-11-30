import { Camera, Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { defaultFormation, FORMATIONS, POSITIONS } from '../../shared/formations'
import { restructureMatch } from '../../shared/plan'
import type { Feeling, Format, Player, Team } from '../../shared/types'
import { Avatar } from '../components/Graphics'
import { Modal, SaveStatus, Segmented } from '../components/Ui'
import { newId, nextMatch, shirt, shortDate } from '../lib/format'
import { resizePhoto } from '../lib/photo'
import { go } from '../lib/router'
import { useStore } from '../lib/store'

export function Roster() {
  const { data, roster, savePlayers } = useStore()
  const [editing, setEditing] = useState<Player | 'new' | null>(null)
  const [saved, setSaved] = useState(false)
  const next = nextMatch(data.matches)
  const update = (player: Player, change: Partial<Player>) =>
    void savePlayers([{ ...player, ...change }])

  return (
    <section className="page roster">
      <header className="page-head">
        <div>
          <p className="eyebrow">Pre-game / Team readiness</p>
          <div className="title-line">
            <h1>Roster</h1>
            {next && <h2 className="soft-title">Check-in for {shortDate(next.date)}</h2>}
          </div>
          <p>A good plan starts with knowing how everyone feels.</p>
        </div>
        <div className="actions">
          <SaveStatus />
          <button type="button" className="button" onClick={() => setEditing('new')}>
            <Plus aria-hidden /> Add player
          </button>
          <button type="button" className="button primary spread" onClick={() => setSaved(true)}>
            Save changes <Check aria-hidden />
          </button>
        </div>
      </header>

      <div className="panel table-wrap">
        <table className="roster-table">
          <thead>
            <tr>
              <th>No.</th>
              <th>Player</th>
              <th>Feeling</th>
              <th>Wants to switch</th>
              <th>Current position</th>
              <th>
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {roster.map((p) => (
              <tr key={p.id}>
                <td className="num">{shirt(p.number)}</td>
                <td>
                  <button
                    type="button"
                    className="player-cell"
                    aria-label={`Edit photo and details for ${p.name}`}
                    onClick={() => setEditing(p)}
                  >
                    <span className="photo-slot">
                      <Avatar player={p} />
                      {!p.photo && <Camera aria-hidden />}
                    </span>
                    <span className="player-name">{p.name}</span>
                    {p.feeling !== 'good' && <span className={`dot ${p.feeling}`} aria-hidden />}
                  </button>
                </td>
                <td>
                  <select
                    aria-label={`How ${p.name} feels`}
                    className={`feeling ${p.feeling}`}
                    value={p.feeling}
                    onChange={(e) => update(p, { feeling: e.target.value as Feeling })}
                  >
                    <option value="good">Good</option>
                    <option value="tired">Tired</option>
                    <option value="sore">Sore</option>
                  </select>
                </td>
                <td>
                  <div className="switch-cell">
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={p.requestedPosition !== null}
                        onChange={(e) =>
                          update(p, {
                            requestedPosition: e.target.checked
                              ? p.position === 'ST'
                                ? 'CM'
                                : 'ST'
                              : null,
                          })
                        }
                      />
                      Request position
                    </label>
                    {p.requestedPosition !== null && (
                      <select
                        className="requested"
                        aria-label={`Position ${p.name} wants`}
                        value={p.requestedPosition}
                        onChange={(e) => update(p, { requestedPosition: e.target.value })}
                      >
                        {Object.keys(POSITIONS).map((label) => (
                          <option key={label}>{label}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </td>
                <td>
                  {p.position} · {POSITIONS[p.position]}
                </td>
                <td>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Edit ${p.name}`}
                    onClick={() => setEditing(p)}
                  >
                    <Pencil aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row note">
        <p>Check-ins sync to the status dots in Game Planner.</p>
        <p>Only tired and sore players get a dot.</p>
      </div>

      <TeamSetup key={data.team.id} />

      {editing && (
        <PlayerForm
          player={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {saved && (
        <Modal label="Check-in saved" onClose={() => setSaved(false)}>
          <p className="eyebrow accent">Check-in saved</p>
          <h2>Everyone is accounted for.</h2>
          <p>
            Player status dots are ready in Game Planner. <SaveStatus />
          </p>
          <button
            type="button"
            className="button primary wide"
            onClick={() => go(next ? `planner/${next.id}` : 'planner')}
          >
            View game planner
          </button>
          <button type="button" className="button wide" onClick={() => setSaved(false)}>
            Stay on roster
          </button>
        </Modal>
      )}
    </section>
  )
}

function TeamSetup() {
  const { data, saveTeam, notify } = useStore()
  const { team, matches } = data
  const [draft, setDraft] = useState<Team>(team)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const changed =
    draft.format !== team.format ||
    draft.blockMinutes !== team.blockMinutes ||
    draft.blockCount !== team.blockCount ||
    draft.formation !== team.formation
  const upcoming = matches.filter((m) => m.status === 'planned')

  const apply = async () => {
    setBusy(true)
    // Only what the coach changed is pushed onto upcoming plans.
    const reshaped = upcoming.map((m) =>
      restructureMatch(
        m,
        draft.format !== team.format || draft.formation !== team.formation
          ? draft.formation
          : null,
        draft.blockCount !== team.blockCount ? draft.blockCount : m.blocks.length,
        draft.blockMinutes !== team.blockMinutes ? draft.blockMinutes : m.blockMinutes,
      ),
    )
    const ok = await saveTeam(draft, reshaped)
    setBusy(false)
    setConfirming(false)
    if (ok) notify({ tone: 'good', text: 'Team setup saved. Upcoming plans are updated.' })
  }

  return (
    <div className="panel team-setup">
      <h2>Team setup</h2>
      <div className="setup-grid">
        <div>
          <h3>Format</h3>
          <Segmented<Format>
            label="Format"
            value={draft.format}
            options={[
              { value: 7, label: '7-a-side' },
              { value: 11, label: '11-a-side' },
            ]}
            onChange={(format) =>
              setDraft({
                ...draft,
                format,
                formation: format === team.format ? team.formation : defaultFormation(format),
              })
            }
          />
        </div>
        <div>
          <h3>Block length</h3>
          <Segmented
            label="Block length"
            value={draft.blockMinutes}
            options={[
              { value: 10, label: '10 min' },
              { value: 12, label: '12 min' },
            ]}
            onChange={(blockMinutes) => setDraft({ ...draft, blockMinutes })}
          />
        </div>
        <div>
          <h3>Blocks per game</h3>
          <Segmented
            label="Blocks per game"
            value={draft.blockCount}
            options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))}
            onChange={(blockCount) => setDraft({ ...draft, blockCount })}
          />
        </div>
        <div>
          <h3>Starting formation</h3>
          <Segmented
            label="Starting formation"
            value={draft.formation}
            options={FORMATIONS[draft.format].map((f) => ({
              value: f,
              label: f.replaceAll('-', '–'),
            }))}
            onChange={(formation) => setDraft({ ...draft, formation })}
          />
        </div>
      </div>
      <button
        type="button"
        className="button primary"
        disabled={!changed || busy}
        onClick={() => setConfirming(true)}
      >
        Apply team setup
      </button>

      {confirming && (
        <Modal label="Apply team setup" onClose={() => setConfirming(false)}>
          <h2>Update upcoming plans?</h2>
          <p>
            {upcoming.length} upcoming {upcoming.length === 1 ? 'plan' : 'plans'} will change to
            match. Players keep the nearest spot; with fewer spots or blocks, some come out of the
            plan. Live and finished games stay as they are.
          </p>
          <div className="dialog-actions">
            <button type="button" className="button primary" disabled={busy} onClick={apply}>
              Apply changes
            </button>
            <button type="button" className="button" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function PlayerForm({ player, onClose }: { player: Player | null; onClose: () => void }) {
  const { data, roster, addPlayer, savePlayers, removePlayer, notify } = useStore()
  const [form, setForm] = useState<Player>(
    player ?? {
      id: newId('player'),
      teamId: data.team.id,
      name: '',
      number: Math.max(0, ...roster.map((p) => p.number)) + 1,
      position: 'CM',
      feeling: 'good',
      requestedPosition: null,
      photo: null,
    },
  )
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)

  return (
    <Modal label={player ? `Edit ${player.name}` : 'Add player'} onClose={onClose}>
      <h2>{player ? 'Edit player' : 'Add player'}</h2>
      <form
        className="form"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          const next = { ...form, name: form.name.trim() }
          const ok = player ? await savePlayers([next]) : await addPlayer(next)
          if (ok) onClose()
          else setBusy(false)
        }}
      >
        <div className="photo-editor">
          <span className="portrait large">
            <Avatar player={{ ...form, name: form.name || '?' }} />
          </span>
          <label className="button">
            <Camera aria-hidden /> {form.photo ? 'Change photo' : 'Add photo'}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                try {
                  const photo = await resizePhoto(file)
                  setForm((f) => ({ ...f, photo }))
                } catch {
                  notify({ tone: 'bad', text: 'That file could not be read as a photo.' })
                }
              }}
            />
          </label>
          {form.photo && (
            <button type="button" className="button" onClick={() => setForm({ ...form, photo: null })}>
              Remove photo
            </button>
          )}
        </div>
        <label>
          Name
          <input
            required
            maxLength={60}
            pattern=".*\S.*"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          Shirt number
          <input
            required
            type="number"
            inputMode="numeric"
            min={0}
            max={99}
            value={form.number}
            onChange={(e) => setForm({ ...form, number: Math.round(Number(e.target.value)) })}
          />
        </label>
        <label>
          Usual position
          <select value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })}>
            {Object.entries(POSITIONS).map(([label, long]) => (
              <option key={label} value={label}>
                {label} · {long}
              </option>
            ))}
          </select>
        </label>
        <div className="dialog-actions">
          <button type="submit" className="button primary" disabled={busy}>
            Save player
          </button>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        </div>
        {player &&
          (removing ? (
            <div className="confirm-remove">
              <p>
                Remove {player.name}? They leave upcoming plans. Finished games keep their minutes.
              </p>
              <button
                type="button"
                className="button danger-button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  if (await removePlayer(player.id)) onClose()
                  else setBusy(false)
                }}
              >
                Yes, remove
              </button>
              <button type="button" className="button" onClick={() => setRemoving(false)}>
                Keep player
              </button>
            </div>
          ) : (
            <button type="button" className="link danger" onClick={() => setRemoving(true)}>
              <Trash2 aria-hidden /> Remove from roster
            </button>
          ))}
      </form>
    </Modal>
  )
}
