/**
 * Picks where data lives. USE_DATABASE=false keeps everything in memory, so nothing
 * connects to Postgres or AWS RDS. Any other value (or none) uses the database.
 */
import * as memory from './memory.js'

export const useDatabase = process.env.USE_DATABASE !== 'false'

// The database code is only loaded when it is used, so memory mode never opens a pool.
const db = useDatabase ? await import('./db.js') : null
const repo = useDatabase ? await import('./repo.js') : null

export const health = async () => {
  if (db) await db.pool.query('SELECT 1')
}
export const listTeams = () => (repo ? repo.listTeams() : memory.listTeams())
export const getTeamData = (id: string) => (repo ? repo.getTeamData(id) : memory.getTeamData(id))
export const saveTeam: typeof memory.saveTeam = (team, matches) =>
  repo ? repo.saveTeam(team, matches) : memory.saveTeam(team, matches)
export const insertPlayer: typeof memory.insertPlayer = (p) =>
  repo ? repo.insertPlayer(db!.pool, p) : memory.insertPlayer(p)
export const updatePlayers: typeof memory.updatePlayers = (p) =>
  repo ? repo.updatePlayers(p) : memory.updatePlayers(p)
export const archivePlayer: typeof memory.archivePlayer = (id) =>
  repo ? repo.archivePlayer(id) : memory.archivePlayer(id)
export const insertMatch: typeof memory.insertMatch = (m) =>
  repo ? db!.transaction((c) => repo.insertMatch(c, m)) : memory.insertMatch(m)
export const saveMatch: typeof memory.saveMatch = (m) =>
  repo ? db!.transaction((c) => repo.saveMatch(c, m)) : memory.saveMatch(m)
