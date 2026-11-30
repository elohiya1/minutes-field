export type Format = 7 | 11
export type Zone = 'defense' | 'midfield' | 'attack'
export const ZONES: Zone[] = ['defense', 'midfield', 'attack']
export const ZONE_LABEL: Record<Zone, string> = {
  defense: 'Defense',
  midfield: 'Midfield',
  attack: 'Attack',
}

/** A position spot on the field. x: 0 (own goal) → 1 (opponent goal). y: 0 → 1 across. */
export interface Slot {
  id: string
  label: string
  x: number
  y: number
  zone: Zone
}

/** slotId → playerId. One key per slot, so a spot can never hold two players. */
export type Lineup = Record<string, string>

export interface Block {
  formation: string
  slots: Slot[]
  lineup: Lineup
}

export type EventType = 'injury' | 'red_card'

export interface MatchEvent {
  id: string
  type: EventType
  minute: number
  blockIndex: number
  playerId: string
  /** Where the player was when they left (null if they were on the bench). */
  position: { label: string; zone: Zone } | null
  replacementId: string | null
  /** Blocks as they were before this event, so it can be undone. */
  before: Block[]
}

export type MatchStatus = 'planned' | 'live' | 'completed'

export interface Match {
  id: string
  teamId: string
  opponent: string
  date: string // YYYY-MM-DD
  kickoff: string
  venue: string
  home: boolean
  status: MatchStatus
  scoreFor: number
  scoreAgainst: number
  blockMinutes: number
  blocks: Block[]
  events: MatchEvent[]
  clockSeconds: number
  clockStartedAt: string | null
  /** Optimistic-concurrency counter, bumped on every save. */
  version: number
}

export interface Player {
  id: string
  teamId: string
  name: string
  number: number
  /** Usual position label, e.g. "CB". */
  position: string
  feeling: Feeling
  requestedPosition: string | null
  photo: string | null // small JPEG data URL
  /** Removed from the roster but kept for past games. */
  archived?: boolean
}

export type Feeling = 'good' | 'tired' | 'sore'

export interface Team {
  id: string
  name: string
  code: string
  ageGroup: string
  season: string
  format: Format
  blockMinutes: number
  blockCount: number
  formation: string
}

export interface TeamData {
  team: Team
  players: Player[]
  matches: Match[]
}
