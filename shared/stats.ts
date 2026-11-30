import { blockStints } from './plan.js'
import type { Match, Player, Zone } from './types.js'

export interface PlayerSeason {
  playerId: string
  totalMinutes: number
  matches: number
  blocks: number
  zoneBlocks: Record<Zone, number>
  zoneMinutes: Record<Zone, number>
  positions: Record<string, { blocks: number; minutes: number }>
  history: { matchId: string; opponent: string; date: string; minutes: number }[]
}

const blank = (playerId: string): PlayerSeason => ({
  playerId,
  totalMinutes: 0,
  matches: 0,
  blocks: 0,
  zoneBlocks: { defense: 0, midfield: 0, attack: 0 },
  zoneMinutes: { defense: 0, midfield: 0, attack: 0 },
  positions: {},
  history: [],
})

/** Season totals from completed matches. A part-block counts as a block in that zone. */
export function seasonStats(matches: Match[], players: Player[]): Record<string, PlayerSeason> {
  const stats = Object.fromEntries(players.map((p) => [p.id, blank(p.id)]))
  const completed = matches
    .filter((m) => m.status === 'completed')
    .sort((a, b) => a.date.localeCompare(b.date))

  for (const m of completed) {
    const inMatch: Record<string, number> = {}
    m.blocks.forEach((_, i) => {
      for (const [id, stint] of Object.entries(blockStints(m, i))) {
        const s = stats[id]
        if (!s) continue
        s.totalMinutes += stint.minutes
        s.blocks += 1
        s.zoneBlocks[stint.zone] += 1
        s.zoneMinutes[stint.zone] += stint.minutes
        const pos = (s.positions[stint.position] ??= { blocks: 0, minutes: 0 })
        pos.blocks += 1
        pos.minutes += stint.minutes
        inMatch[id] = (inMatch[id] ?? 0) + stint.minutes
      }
    })
    for (const s of Object.values(stats)) {
      const minutes = inMatch[s.playerId] ?? 0
      if (minutes > 0) s.matches += 1
      s.history.push({ matchId: m.id, opponent: m.opponent, date: m.date, minutes })
    }
  }
  return stats
}

export const seasonMinutesMap = (stats: Record<string, PlayerSeason>) =>
  Object.fromEntries(Object.values(stats).map((s) => [s.playerId, s.totalMinutes]))
