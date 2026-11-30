/**
 * Pure game-plan rules: who is where, what a drop is allowed to do, how minutes add up,
 * and how the plan reflows after an injury or red card. No React, no database.
 */
import {
  buildSlots,
  FORMATIONS,
  formationSize,
  KEEPER_SLOT_ID,
  positionZone,
  zoneForX,
} from './formations.js'
import type { Block, EventType, Lineup, Match, MatchEvent, Player, Slot, Zone } from './types.js'

export const emptyBlock = (formation: string): Block => ({
  formation,
  slots: buildSlots(formation),
  lineup: {},
})

export const createBlocks = (formation: string, count: number): Block[] =>
  Array.from({ length: count }, () => emptyBlock(formation))

const isKeeper = (p: Player) => p.position === KEEPER_SLOT_ID

export const matchLength = (m: Match) => m.blocks.length * m.blockMinutes
export const blockStart = (m: Match, i: number) => i * m.blockMinutes
export const blockEnd = (m: Match, i: number) => (i + 1) * m.blockMinutes
export const blockIndexAt = (m: Match, minute: number) =>
  Math.min(m.blocks.length - 1, Math.max(0, Math.floor(minute / m.blockMinutes)))

export const slotOf = (block: Block, playerId: string): string | null =>
  Object.keys(block.lineup).find((s) => block.lineup[s] === playerId) ?? null

export const exitEvent = (m: Match, playerId: string): MatchEvent | null =>
  m.events.find((e) => e.playerId === playerId) ?? null

/** Why a player cannot be placed in this block, if anything. */
export function unavailableIn(m: Match, playerId: string, blockIndex: number): EventType | null {
  const e = exitEvent(m, playerId)
  return e && blockIndex >= e.blockIndex ? e.type : null
}

export interface Stint {
  minutes: number
  position: string
  zone: Zone
}

/** Minutes each player gets in one block, including part-blocks around injuries and cards. */
export function blockStints(m: Match, blockIndex: number): Record<string, Stint> {
  const block = m.blocks[blockIndex]
  const start = blockStart(m, blockIndex)
  const end = blockEnd(m, blockIndex)
  const events = m.events.filter((e) => e.blockIndex === blockIndex)
  const enteredAt = (id: string) =>
    events.find((e) => e.replacementId === id)?.minute ?? start

  const stints: Record<string, Stint> = {}
  for (const e of events) {
    const minutes = e.minute - enteredAt(e.playerId)
    if (e.position && minutes > 0) {
      stints[e.playerId] = { minutes, position: e.position.label, zone: e.position.zone }
    }
  }
  for (const slot of block.slots) {
    const id = block.lineup[slot.id]
    if (!id || events.some((e) => e.playerId === id)) continue
    const minutes = end - enteredAt(id)
    if (minutes > 0) stints[id] = { minutes, position: slot.label, zone: slot.zone }
  }
  return stints
}

/** Total minutes per player across the whole match plan. */
export function matchMinutes(m: Match): Record<string, number> {
  const totals: Record<string, number> = {}
  m.blocks.forEach((_, i) => {
    for (const [id, s] of Object.entries(blockStints(m, i))) {
      totals[id] = (totals[id] ?? 0) + s.minutes
    }
  })
  return totals
}

const withBlock = (m: Match, i: number, block: Block): Match => ({
  ...m,
  blocks: m.blocks.map((b, j) => (j === i ? block : b)),
})

export type RejectReason = 'occupied' | 'invalid' | 'injury' | 'red_card'
export type DropResult =
  | { ok: true; match: Match }
  | { ok: false; reason: RejectReason; occupantId?: string }

/** Put a player on a spot. Works from the bench or from another spot. */
export function placePlayer(
  m: Match,
  blockIndex: number,
  playerId: string,
  slotId: string,
): DropResult {
  const block = m.blocks[blockIndex]
  if (!block.slots.some((s) => s.id === slotId)) return { ok: false, reason: 'invalid' }
  const out = unavailableIn(m, playerId, blockIndex)
  if (out) return { ok: false, reason: out }
  const occupantId = block.lineup[slotId]
  if (occupantId === playerId) return { ok: true, match: m }
  if (occupantId) return { ok: false, reason: 'occupied', occupantId }

  const lineup: Lineup = { ...block.lineup }
  const from = slotOf(block, playerId)
  if (from) delete lineup[from]
  lineup[slotId] = playerId
  return { ok: true, match: withBlock(m, blockIndex, { ...block, lineup }) }
}

/**
 * The deliberate follow-up to a rejected drop: two players on the field trade spots,
 * or a bench player takes the spot and its occupant goes to the bench.
 */
export function swapInto(
  m: Match,
  blockIndex: number,
  playerId: string,
  slotId: string,
): DropResult {
  const block = m.blocks[blockIndex]
  if (!block.slots.some((s) => s.id === slotId)) return { ok: false, reason: 'invalid' }
  const out = unavailableIn(m, playerId, blockIndex)
  if (out) return { ok: false, reason: out }
  const occupantId = block.lineup[slotId]
  const from = slotOf(block, playerId)
  const lineup: Lineup = { ...block.lineup, [slotId]: playerId }
  if (from && from !== slotId) {
    if (occupantId) lineup[from] = occupantId
    else delete lineup[from]
  }
  return { ok: true, match: withBlock(m, blockIndex, { ...block, lineup }) }
}

export function removeFromBlock(m: Match, blockIndex: number, playerId: string): Match {
  const block = m.blocks[blockIndex]
  const from = slotOf(block, playerId)
  if (!from) return m
  const lineup = { ...block.lineup }
  delete lineup[from]
  return withBlock(m, blockIndex, { ...block, lineup })
}

/** Nearest spot within `radius` pixels of a point on the drawn field, or null. */
export function snapSlot(
  slots: Slot[],
  point: { x: number; y: number },
  size: { width: number; height: number },
  radius: number,
): Slot | null {
  let best: Slot | null = null
  let bestDistance = radius
  for (const s of slots) {
    const d = Math.hypot(s.x * size.width - point.x, s.y * size.height - point.y)
    if (d <= bestDistance) {
      best = s
      bestDistance = d
    }
  }
  return best
}

const distance = (a: Slot, b: Slot) => Math.hypot((a.x - b.x) * 1.5, a.y - b.y)

/**
 * Move a lineup onto a new set of spots, keeping everyone as close to where they were
 * as possible. If there are more players than spots, those with the most minutes sit.
 */
export function reshapeBlock(
  block: Block,
  formation: string,
  slots: Slot[] = buildSlots(formation),
  minutes: Record<string, number> = {},
): Block {
  const lineup: Lineup = {}
  const keeper = block.lineup[KEEPER_SLOT_ID]
  if (keeper) lineup[KEEPER_SLOT_ID] = keeper

  const targets = slots.filter((s) => s.id !== KEEPER_SLOT_ID)
  const players = block.slots
    .filter((s) => s.id !== KEEPER_SLOT_ID && block.lineup[s.id])
    .map((s) => ({ id: block.lineup[s.id], from: s }))
    .sort((a, b) => (minutes[a.id] ?? 0) - (minutes[b.id] ?? 0))
    .slice(0, targets.length)

  // Greedy nearest pairs, then swap pairs while it shortens the total movement.
  const pairs = players
    .flatMap((p) => targets.map((t) => ({ p, t, d: distance(p.from, t) })))
    .sort((a, b) => a.d - b.d)
  const chosen = new Map<(typeof players)[number], Slot>()
  const taken = new Set<string>()
  for (const { p, t } of pairs) {
    if (chosen.has(p) || taken.has(t.id)) continue
    chosen.set(p, t)
    taken.add(t.id)
  }
  const cost = (p: (typeof players)[number], t: Slot) => distance(p.from, t) ** 2
  let improved = true
  while (improved) {
    improved = false
    for (const a of players) {
      for (const b of players) {
        const ta = chosen.get(a)!
        const tb = chosen.get(b)!
        if (a !== b && cost(a, tb) + cost(b, ta) < cost(a, ta) + cost(b, tb) - 1e-9) {
          chosen.set(a, tb)
          chosen.set(b, ta)
          improved = true
        }
      }
    }
  }
  for (const [p, t] of chosen) lineup[t.id] = p.id
  return { formation, slots, lineup }
}

export function setFormation(m: Match, blockIndexes: number[], formation: string): Match {
  const minutes = matchMinutes(m)
  return {
    ...m,
    blocks: m.blocks.map((b, i) =>
      blockIndexes.includes(i) && formationSize(formation) === b.slots.length
        ? reshapeBlock(b, formation, buildSlots(formation), minutes)
        : b,
    ),
  }
}

/** Spacing (fractions of the field) closer than which two player markers would overlap. */
export const MIN_SPOT_GAP = { x: 0.11, y: 0.26 }

/** Drag a position spot to a new place on the field (custom layouts). */
export function moveSpot(block: Block, slotId: string, x: number, y: number): Block | null {
  if (slotId === KEEPER_SLOT_ID) return null
  const nx = Math.min(0.94, Math.max(0.16, x))
  const ny = Math.min(1, Math.max(0, y))
  const clash = block.slots.some(
    (s) =>
      s.id !== slotId &&
      Math.abs(s.x - nx) < MIN_SPOT_GAP.x &&
      Math.abs(s.y - ny) < MIN_SPOT_GAP.y,
  )
  if (clash) return null
  return {
    ...block,
    slots: block.slots.map((s) =>
      s.id === slotId ? { ...s, x: nx, y: ny, zone: zoneForX(nx) } : s,
    ),
  }
}

export interface Candidate {
  player: Player
  /** How many of the affected blocks they can take over. */
  freeBlocks: number
  affectedBlocks: number
  matchMinutes: number
}

/**
 * Bench players who could take over from `playerId`, best first: free in the most
 * affected blocks, then fewest minutes, then a matching preferred zone.
 */
export function replacementCandidates(
  m: Match,
  players: Player[],
  playerId: string,
  minute: number,
  seasonMinutes: Record<string, number> = {},
): Candidate[] {
  const from = blockIndexAt(m, minute)
  const affected = m.blocks
    .map((b, i) => ({ b, i, slotId: slotOf(b, playerId) }))
    .filter((x) => x.i >= from && x.slotId)
  const minutes = matchMinutes(m)
  const spot = affected[0]?.b.slots.find((s) => s.id === affected[0].slotId)
  const keeperNeeded = affected[0]?.slotId === KEEPER_SLOT_ID

  return players
    .filter((p) => p.id !== playerId && !exitEvent(m, p.id))
    .map((player) => ({
      player,
      freeBlocks: affected.filter((x) => !slotOf(x.b, player.id)).length,
      affectedBlocks: affected.length,
      matchMinutes: minutes[player.id] ?? 0,
    }))
    .filter((c) => c.freeBlocks > 0)
    .sort(
      (a, b) =>
        (keeperNeeded ? Number(isKeeper(b.player)) - Number(isKeeper(a.player)) : 0) ||
        b.freeBlocks - a.freeBlocks ||
        a.matchMinutes - b.matchMinutes ||
        Number(positionZone(b.player.position) === spot?.zone) -
          Number(positionZone(a.player.position) === spot?.zone) ||
        (seasonMinutes[a.player.id] ?? 0) - (seasonMinutes[b.player.id] ?? 0) ||
        a.player.number - b.player.number,
    )
}

export interface EventInput {
  id: string
  type: EventType
  playerId: string
  minute: number
  /** Injury only: preferred replacement. Defaults to the best candidate. */
  replacementId?: string | null
  /** Red card only: shape for the remaining players. */
  formation?: string
}

export interface PlanChange {
  blockIndex: number
  outId: string
  inId: string | null
  position: string
}

export type EventResult =
  | { ok: true; match: Match; changes: PlanChange[] }
  | { ok: false; message: string }

export function eventProblem(m: Match, playerId: string, minute: number): string | null {
  if (!Number.isInteger(minute) || minute < 0 || minute >= matchLength(m)) {
    return `Enter a minute from 0 to ${matchLength(m) - 1}.`
  }
  if (exitEvent(m, playerId)) return 'This player is already out of the match.'
  const last = Math.max(0, ...m.events.map((e) => e.minute))
  if (minute < last) {
    return `Something is already recorded at minute ${last}. Undo it first to go earlier.`
  }
  return null
}

/**
 * Record an injury or red card and reflow every remaining block.
 * Injury: a bench player takes the spot. Red card: the team plays one short.
 */
export function applyEvent(
  m: Match,
  players: Player[],
  input: EventInput,
  seasonMinutes: Record<string, number> = {},
): EventResult {
  const problem = eventProblem(m, input.playerId, input.minute)
  if (problem) return { ok: false, message: problem }

  const from = blockIndexAt(m, input.minute)
  const current = m.blocks[from]
  const currentSlotId = slotOf(current, input.playerId)
  const currentSlot = current.slots.find((s) => s.id === currentSlotId) ?? null
  const ranked = replacementCandidates(m, players, input.playerId, input.minute, seasonMinutes)
  const order = [
    ...ranked.filter((c) => c.player.id === input.replacementId),
    ...ranked.filter((c) => c.player.id !== input.replacementId),
  ].map((c) => c.player.id)

  const reducedSize = current.slots.length - 1
  const shortHanded =
    input.type === 'red_card' && currentSlot !== null && FORMATIONS[reducedSize] !== undefined
  const formation =
    input.formation && formationSize(input.formation) === reducedSize
      ? input.formation
      : FORMATIONS[reducedSize]?.[0]

  const minutes = matchMinutes(m)
  const changes: PlanChange[] = []
  let currentReplacement: string | null = null

  const blocks = m.blocks.map((block, i) => {
    if (i < from) return block
    const slotId = slotOf(block, input.playerId)
    const lineup = { ...block.lineup }
    if (slotId) delete lineup[slotId]
    let next: Block = { ...block, lineup }

    if (input.type === 'injury' && slotId) {
      const inId = order.find((id) => !slotOf(block, id)) ?? null
      if (inId) lineup[slotId] = inId
      if (i === from) currentReplacement = inId
      const label = block.slots.find((s) => s.id === slotId)!.label
      changes.push({ blockIndex: i, outId: input.playerId, inId, position: label })
    }

    if (input.type === 'red_card') {
      if (slotId) {
        const label = block.slots.find((s) => s.id === slotId)!.label
        changes.push({ blockIndex: i, outId: input.playerId, inId: null, position: label })
      }
      if (shortHanded && block.slots.length > reducedSize) {
        next = reshapeBlock(next, formation!, buildSlots(formation!), minutes)
      }
    }
    return next
  })

  const event: MatchEvent = {
    id: input.id,
    type: input.type,
    minute: input.minute,
    blockIndex: from,
    playerId: input.playerId,
    position: currentSlot ? { label: currentSlot.label, zone: currentSlot.zone } : null,
    replacementId: currentReplacement,
    before: m.blocks,
  }
  return { ok: true, match: { ...m, blocks, events: [...m.events, event] }, changes }
}

/** Remove the most recent event and restore the plan as it was before it. */
export function undoLastEvent(m: Match): Match {
  const last = m.events[m.events.length - 1]
  if (!last) return m
  return { ...m, blocks: last.before, events: m.events.slice(0, -1) }
}

/** Fill empty spots in a block with the available players who have the fewest minutes. */
export function fillFairly(
  m: Match,
  players: Player[],
  blockIndex: number,
  seasonMinutes: Record<string, number> = {},
): Match {
  let match = m
  const spots = m.blocks[blockIndex].slots.filter((s) => !m.blocks[blockIndex].lineup[s.id])
  // The keeper spot goes first so a keeper is not used up elsewhere.
  for (const spot of spots) {
    const minutes = matchMinutes(match)
    const keeperSpot = spot.id === KEEPER_SLOT_ID
    const pick = players
      .filter(
        (p) =>
          !unavailableIn(match, p.id, blockIndex) && !slotOf(match.blocks[blockIndex], p.id),
      )
      .sort(
        (a, b) =>
          (keeperSpot
            ? Number(isKeeper(b)) - Number(isKeeper(a))
            : Number(isKeeper(a)) - Number(isKeeper(b))) ||
          (minutes[a.id] ?? 0) - (minutes[b.id] ?? 0) ||
          Number(positionZone(b.position) === spot.zone) -
            Number(positionZone(a.position) === spot.zone) ||
          (seasonMinutes[a.id] ?? 0) - (seasonMinutes[b.id] ?? 0) ||
          a.number - b.number,
      )[0]
    if (!pick) break
    const result = placePlayer(match, blockIndex, pick.id, spot.id)
    if (result.ok) match = result.match
  }
  return match
}

/**
 * Re-shape an un-played match for a new format or block structure.
 * A null formation keeps each block's own shape.
 */
export function restructureMatch(
  m: Match,
  formation: string | null,
  blockCount: number,
  blockMinutes: number,
): Match {
  const minutes = matchMinutes(m)
  const blocks = Array.from({ length: blockCount }, (_, i) => {
    const old = m.blocks[i]
    if (!old) return emptyBlock(formation ?? m.blocks[m.blocks.length - 1].formation)
    return formation ? reshapeBlock(old, formation, buildSlots(formation), minutes) : old
  })
  return { ...m, blocks, blockMinutes, events: [], clockSeconds: 0, clockStartedAt: null }
}

export function clockSecondsNow(m: Match, now = Date.now()): number {
  const running = m.clockStartedAt ? (now - Date.parse(m.clockStartedAt)) / 1000 : 0
  return Math.min(matchLength(m) * 60, Math.max(0, m.clockSeconds + running))
}
