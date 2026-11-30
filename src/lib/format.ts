import type { Match, Player } from '../../shared/types'

const asDate = (iso: string) => new Date(`${iso}T12:00:00`)

/** "Nov 14" */
export const shortDate = (iso: string) =>
  asDate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export const weekday = (iso: string) =>
  asDate(iso).toLocaleDateString('en-US', { weekday: 'long' })

export const firstName = (p: Player | undefined) => p?.name.split(' ')[0] ?? 'Player'

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')

export const shirt = (n: number) => String(n).padStart(2, '0')

/** Scoreboard abbreviation, e.g. Westfield → WES. */
export const teamCode = (name: string) =>
  name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase()

export const clockText = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** "Match 06": position within the team's season. */
export const matchNumber = (matches: Match[], match: Match) =>
  String(matches.findIndex((m) => m.id === match.id) + 1).padStart(2, '0')

export const nextMatch = (matches: Match[]) =>
  matches.find((m) => m.status === 'live') ?? matches.find((m) => m.status === 'planned')

export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/** "Alex", "Alex and Sam", "Alex, Sam and Riley" */
export function listNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
