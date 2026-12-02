/**
 * A stand-in for the database that keeps everything in memory, so the app can run with no
 * Postgres at all (USE_DATABASE=false). Changes last until the server restarts.
 */
import { sampleSeason } from '../shared/seed.js'
import type { Match, Player, Team, TeamData } from '../shared/types.js'
import { Conflict, NotFound } from './errors.js'

type Data = { team: Team; players: (Player & { archived?: boolean })[]; matches: Match[] }

const clone = <T>(value: T): T => structuredClone(value)
const data = new Map<string, Data>(
  sampleSeason().map((d) => [d.team.id, { team: d.team, players: d.players, matches: d.matches }]),
)

const uniqueNumber = () =>
  Object.assign(new Error('duplicate shirt number'), {
    code: '23505',
    constraint: 'players_team_number',
  })

function assertNumberFree(team: Data, p: Player) {
  if (team.players.some((o) => o.id !== p.id && !o.archived && o.number === p.number)) {
    throw uniqueNumber()
  }
}

const teamOf = (id: string) => {
  const found = data.get(id)
  if (!found) throw new NotFound('Team not found')
  return found
}

const findMatch = (id: string) => {
  for (const t of data.values()) {
    const m = t.matches.find((m) => m.id === id)
    if (m) return { t, m }
  }
  return null
}

export const listTeams = async (): Promise<Team[]> => [...data.values()].map((d) => clone(d.team))

export async function getTeamData(teamId: string): Promise<TeamData> {
  const t = teamOf(teamId)
  return clone({
    team: t.team,
    players: [...t.players].sort((a, b) => a.number - b.number || a.name.localeCompare(b.name)),
    matches: [...t.matches].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
  }) as TeamData
}

export async function insertPlayer(p: Player) {
  const t = teamOf(p.teamId)
  if (t.players.some((o) => o.id === p.id)) throw uniqueNumber()
  assertNumberFree(t, p)
  t.players.push(clone(p))
}

export async function updatePlayers(players: Player[]) {
  for (const p of players) {
    const row = teamOf(p.teamId).players.find((o) => o.id === p.id)
    if (!row) throw new NotFound('Player not found')
  }
  for (const p of players) {
    const t = teamOf(p.teamId)
    assertNumberFree(t, p)
    Object.assign(t.players.find((o) => o.id === p.id)!, clone(p))
  }
}

export async function archivePlayer(playerId: string) {
  for (const t of data.values()) {
    const player = t.players.find((p) => p.id === playerId)
    if (!player) continue
    player.archived = true
    for (const m of t.matches) {
      if (m.status !== 'planned') continue
      let touched = false
      for (const b of m.blocks) {
        for (const [slot, id] of Object.entries(b.lineup)) {
          if (id === playerId) {
            delete b.lineup[slot]
            touched = true
          }
        }
      }
      if (touched) m.version += 1
    }
    return
  }
  throw new NotFound('Player not found')
}

export async function insertMatch(m: Match) {
  const t = teamOf(m.teamId)
  if (findMatch(m.id)) throw uniqueNumber()
  t.matches.push(clone(m))
}

export async function saveMatch(m: Match): Promise<number> {
  const found = findMatch(m.id)
  if (!found || found.m.teamId !== m.teamId || found.m.version !== m.version) {
    throw new Conflict('This match was changed on another device')
  }
  const version = m.version + 1
  found.t.matches[found.t.matches.indexOf(found.m)] = { ...clone(m), version }
  return version
}

export async function saveTeam(team: Team, matches: Match[]) {
  const t = teamOf(team.id)
  for (const m of matches) if (m.teamId !== team.id) throw new NotFound('Match is not on this team')
  // Check every match first so a failure changes nothing.
  for (const m of matches) {
    const found = findMatch(m.id)
    if (!found || found.m.version !== m.version) {
      throw new Conflict('This match was changed on another device')
    }
  }
  t.team = clone(team)
  for (const m of matches) await saveMatch(m)
}
