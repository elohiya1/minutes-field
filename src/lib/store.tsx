/**
 * Team data plus saving. Edits show immediately and are written to the database in
 * order; if the connection drops they are retried until they get through.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { seasonMinutesMap, seasonStats, type PlayerSeason } from '../../shared/stats'
import type { Match, Player, Team, TeamData } from '../../shared/types'
import { api, ApiError, hasPasscode, setPasscode, storage } from './api'

const TEAM_KEY = 'minutes-field.team'

export type SaveState = 'saved' | 'saving' | 'retrying'
export interface Toast {
  id: number
  tone: 'good' | 'bad'
  text: string
  action?: { label: string; run: () => void }
}

export interface Store {
  teams: Team[]
  data: TeamData
  /** Players currently on the roster. */
  roster: Player[]
  playersById: Record<string, Player>
  stats: Record<string, PlayerSeason>
  seasonMinutes: Record<string, number>
  saveState: SaveState
  selectTeam: (id: string) => void
  updateMatch: (matchId: string, change: (m: Match) => Match) => void
  addMatch: (match: Match) => Promise<boolean>
  saveTeam: (team: Team, matches: Match[]) => Promise<boolean>
  savePlayers: (players: Player[]) => Promise<boolean>
  addPlayer: (player: Player) => Promise<boolean>
  removePlayer: (playerId: string) => Promise<boolean>
  notify: (toast: Omit<Toast, 'id'>) => void
  dismiss: () => void
  toast: Toast | null
}

const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('Store is not ready')
  return store
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function StoreProvider({ children }: { children: ReactNode }) {
  const [teams, setTeams] = useState<Team[]>([])
  const [data, setData] = useState<TeamData | null>(null)
  const [problem, setProblem] = useState<ApiError | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [toast, setToast] = useState<Toast | null>(null)

  const dataRef = useRef<TeamData | null>(null)
  /** Newest unsaved copy of each edited match. */
  const pending = useRef(new Map<string, Match>())
  const versions = useRef(new Map<string, number>())
  const flushing = useRef<Promise<void> | null>(null)
  const loadToken = useRef(0)

  const apply = useCallback((next: TeamData) => {
    dataRef.current = next
    setData(next)
  }, [])

  const notify = useCallback((t: Omit<Toast, 'id'>) => setToast({ ...t, id: Date.now() }), [])
  const dismiss = useCallback(() => setToast(null), [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.action ? 8000 : 4500)
    return () => clearTimeout(timer)
  }, [toast])

  const load = useCallback(
    async (teamId?: string) => {
      const token = ++loadToken.current
      try {
        const list = await api<Team[]>('GET', '/teams')
        const wanted = teamId ?? storage.get(TEAM_KEY)
        const id = list.find((t) => t.id === wanted)?.id ?? list[0]?.id
        if (!id) throw new ApiError('The database is empty. Run “npm run db:setup”.', 404)
        const next = await api<TeamData>('GET', `/teams/${id}`)
        // Ignore a reply that a newer load or a newer edit has overtaken.
        if (token !== loadToken.current || pending.current.size) return
        for (const m of next.matches) versions.current.set(m.id, m.version)
        storage.set(TEAM_KEY, id)
        setTeams(list)
        setProblem(null)
        apply(next)
      } catch (error) {
        if (token !== loadToken.current) return
        const e = error as ApiError
        // A background refresh failing should not blank a working screen.
        if (!dataRef.current || e.status === 401) setProblem(e)
      }
    },
    [apply],
  )

  const flush = useCallback((): Promise<void> => {
    flushing.current ??= (async () => {
      while (pending.current.size) {
        const [id, match] = pending.current.entries().next().value!
        setSaveState((s) => (s === 'retrying' ? s : 'saving'))
        try {
          const { version } = await api<{ version: number }>('PUT', `/matches/${id}`, {
            ...match,
            version: versions.current.get(id) ?? match.version,
          })
          versions.current.set(id, version)
          if (pending.current.get(id) === match) pending.current.delete(id)
          setSaveState('saving')
        } catch (error) {
          const e = error as ApiError
          if (e.status === 0 || e.status >= 500) {
            setSaveState('retrying')
            await wait(3000)
            continue
          }
          if (e.status === 401) {
            setProblem(e)
            setSaveState('retrying')
            await wait(3000)
            continue
          }
          pending.current.delete(id)
          notify({
            tone: 'bad',
            text:
              e.status === 409
                ? 'This match was changed on another device. Showing the latest version.'
                : `Change not saved: ${e.message}`,
          })
          await load(dataRef.current?.team.id)
        }
      }
      setSaveState('saved')
    })().finally(() => {
      flushing.current = null
    })
    return flushing.current
  }, [load, notify])

  useEffect(() => {
    void load()
    // Picks up changes made on another device when the coach comes back to the tab.
    const refresh = () => {
      if (document.visibilityState === 'visible' && !pending.current.size) {
        void load(dataRef.current?.team.id)
      }
    }
    const guard = (event: BeforeUnloadEvent) => {
      if (pending.current.size) event.preventDefault()
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('beforeunload', guard)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('beforeunload', guard)
    }
  }, [load])

  const updateMatch = useCallback(
    (matchId: string, change: (m: Match) => Match) => {
      const current = dataRef.current
      const match = current?.matches.find((m) => m.id === matchId)
      if (!current || !match) return
      const next = change(match)
      if (next === match) return
      loadToken.current++
      pending.current.set(matchId, next)
      apply({ ...current, matches: current.matches.map((m) => (m.id === matchId ? next : m)) })
      void flush()
    },
    [apply, flush],
  )

  /** For changes where the coach should wait for the database before moving on. */
  const request = useCallback(
    async (work: () => Promise<unknown>) => {
      try {
        await flush()
        setSaveState('saving')
        await work()
        await load(dataRef.current?.team.id)
        setSaveState('saved')
        return true
      } catch (error) {
        setSaveState('saved')
        notify({ tone: 'bad', text: `Not saved: ${(error as Error).message}` })
        // Put the screen back to what the database actually holds.
        await load(dataRef.current?.team.id)
        return false
      }
    },
    [flush, load, notify],
  )

  const derived = useMemo(() => {
    if (!data) return null
    const stats = seasonStats(data.matches, data.players)
    return {
      roster: data.players.filter((p) => !p.archived),
      playersById: Object.fromEntries(data.players.map((p) => [p.id, p])),
      stats,
      seasonMinutes: seasonMinutesMap(stats),
    }
  }, [data])

  if (problem?.status === 401) {
    return (
      <PasscodeScreen
        onSubmit={(code) => {
          setPasscode(code)
          setProblem(null)
          void load()
        }}
      />
    )
  }
  if (!data || !derived) {
    return (
      <main className="splash">
        <h1>Hello world</h1>
        {problem ? (
          <>
            <p role="alert">{problem.message}</p>
            <button className="button primary" onClick={() => void load()}>
              Try again
            </button>
          </>
        ) : (
          <p>Loading your team…</p>
        )}
      </main>
    )
  }

  const store: Store = {
    teams,
    data,
    ...derived,
    saveState,
    toast,
    notify,
    dismiss,
    updateMatch,
    selectTeam: (id) => void flush().then(() => load(id)),
    addMatch: (match) => request(() => api('POST', '/matches', match)),
    saveTeam: (team, matches) =>
      request(() =>
        api('PUT', `/teams/${team.id}`, {
          team,
          matches: matches.map((m) => ({
            ...m,
            version: versions.current.get(m.id) ?? m.version,
          })),
        }),
      ),
    savePlayers: (players) => {
      // Show the change at once; a failed save reloads the stored values.
      const changed = new Map(players.map((p) => [p.id, p]))
      const current = dataRef.current!
      apply({ ...current, players: current.players.map((p) => changed.get(p.id) ?? p) })
      return request(() => api('PUT', '/players', players))
    },
    addPlayer: (player) => request(() => api('POST', '/players', player)),
    removePlayer: (id) => request(() => api('DELETE', `/players/${id}`)),
  }

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}

function PasscodeScreen({ onSubmit }: { onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('')
  return (
    <main className="splash">
      <h1>Hello world</h1>
      <p>Enter the coach passcode to open your team.</p>
      {hasPasscode() && <p role="alert">That passcode didn’t work. Try again.</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit(code)
        }}
      >
        <input
          type="password"
          aria-label="Passcode"
          autoComplete="current-password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button className="button primary" type="submit">
          Open team
        </button>
      </form>
    </main>
  )
}
