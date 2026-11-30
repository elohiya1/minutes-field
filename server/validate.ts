/** Hand-written checks for everything the API accepts. */
import { POSITIONS } from '../shared/formations.js'
import type { Block, Match, Player, Team } from '../shared/types.js'

export class Invalid extends Error {}

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Invalid(`Invalid ${what}`)
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown, max = 80): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max
const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const isId = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v)
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const ZONES = ['defense', 'midfield', 'attack']
const MAX_PHOTO = 300_000

export function player(v: unknown): Player {
  check(isObject(v), 'player')
  check(isId(v.id) && isId(v.teamId), 'player id')
  check(isText(v.name, 60) && v.name.trim(), 'player name')
  check(isInt(v.number, 0, 99), 'shirt number (0–99)')
  check(typeof v.position === 'string' && v.position in POSITIONS, 'position')
  check(['good', 'tired', 'sore'].includes(v.feeling as string), 'feeling')
  check(
    v.requestedPosition === null ||
      (typeof v.requestedPosition === 'string' && v.requestedPosition in POSITIONS),
    'requested position',
  )
  check(
    v.photo === null ||
      (typeof v.photo === 'string' &&
        v.photo.length <= MAX_PHOTO &&
        /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(v.photo)),
    'photo',
  )
  return v as unknown as Player
}

function block(v: unknown): asserts v is Block {
  check(isObject(v) && isText(v.formation, 12), 'block')
  check(Array.isArray(v.slots) && v.slots.length >= 1 && v.slots.length <= 11, 'field spots')
  const ids = new Set<string>()
  for (const s of v.slots) {
    check(isObject(s) && isId(s.id) && isText(s.label, 4), 'spot')
    check(typeof s.x === 'number' && s.x >= 0 && s.x <= 1, 'spot position')
    check(typeof s.y === 'number' && s.y >= 0 && s.y <= 1, 'spot position')
    check(ZONES.includes(s.zone as string), 'zone')
    ids.add(s.id)
  }
  check(ids.size === v.slots.length, 'duplicate spot')
  check(isObject(v.lineup), 'lineup')
  const used = new Set<unknown>()
  for (const [slotId, playerId] of Object.entries(v.lineup)) {
    check(ids.has(slotId) && isId(playerId), 'lineup entry')
    check(!used.has(playerId), 'lineup: a player is on two spots')
    used.add(playerId)
  }
}

export function match(v: unknown): Match {
  check(isObject(v), 'match')
  check(isId(v.id) && isId(v.teamId), 'match id')
  check(isText(v.opponent, 60) && v.opponent.trim(), 'opponent')
  check(isDate(v.date), 'date')
  check(typeof v.kickoff === 'string' && v.kickoff.length <= 20, 'kickoff time')
  check(typeof v.venue === 'string' && v.venue.length <= 80, 'venue')
  check(typeof v.home === 'boolean', 'home or away')
  check(['planned', 'live', 'completed'].includes(v.status as string), 'status')
  check(isInt(v.scoreFor, 0, 99) && isInt(v.scoreAgainst, 0, 99), 'score')
  check(v.blockMinutes === 10 || v.blockMinutes === 12, 'block length')
  check(isInt(v.clockSeconds, 0, 6000), 'clock')
  check(
    v.clockStartedAt === null ||
      (typeof v.clockStartedAt === 'string' && !Number.isNaN(Date.parse(v.clockStartedAt))),
    'clock start',
  )
  check(isInt(v.version, 1, 1e9), 'version')
  check(Array.isArray(v.blocks) && v.blocks.length >= 1 && v.blocks.length <= 8, 'blocks')
  v.blocks.forEach(block)
  check(Array.isArray(v.events) && v.events.length <= 22, 'events')
  for (const e of v.events) {
    check(isObject(e) && isId(e.id) && isId(e.playerId), 'event')
    check(e.type === 'injury' || e.type === 'red_card', 'event type')
    check(isInt(e.minute, 0, 100), 'event minute')
    check(isInt(e.blockIndex, 0, v.blocks.length - 1), 'event block')
    check(e.replacementId === null || isId(e.replacementId), 'replacement')
    check(
      e.position === null ||
        (isObject(e.position) &&
          isText(e.position.label, 4) &&
          ZONES.includes(e.position.zone as string)),
      'event position',
    )
    check(Array.isArray(e.before) && e.before.length === v.blocks.length, 'event history')
    e.before.forEach(block)
  }
  return v as unknown as Match
}

export function team(v: unknown): Team {
  check(isObject(v) && isId(v.id), 'team')
  check(v.format === 7 || v.format === 11, 'format')
  check(v.blockMinutes === 10 || v.blockMinutes === 12, 'block length')
  check(isInt(v.blockCount, 1, 8), 'number of blocks')
  check(isText(v.formation, 12), 'formation')
  return v as unknown as Team
}
