import { describe, expect, it } from 'vitest'
import { buildSlots, FORMATIONS, formationSize } from '../shared/formations'
import {
  applyEvent,
  createBlocks,
  fillFairly,
  matchMinutes,
  moveSpot,
  placePlayer,
  removeFromBlock,
  replacementCandidates,
  restructureMatch,
  slotOf,
  snapSlot,
  swapInto,
  undoLastEvent,
} from '../shared/plan'
import { sampleSeason } from '../shared/seed'
import { seasonStats } from '../shared/stats'
import type { Match, Player } from '../shared/types'

const positions = ['GK', 'CB', 'CB', 'LW', 'CM', 'RW', 'ST', 'CM', 'ST', 'CB']
const players: Player[] = positions.map((position, i) => ({
  id: `p${i}`,
  teamId: 't',
  name: `Player ${i}`,
  number: i + 1,
  position,
  feeling: 'good',
  requestedPosition: null,
  photo: null,
}))

/** About 10 players, 4 blocks of 10 minutes, 7-a-side, p0–p6 starting every block. */
function testMatch(): Match {
  let match: Match = {
    id: 'm',
    teamId: 't',
    opponent: 'Test',
    date: '2026-11-21',
    kickoff: '10:00 AM',
    venue: '',
    home: true,
    status: 'live',
    scoreFor: 0,
    scoreAgainst: 0,
    blockMinutes: 10,
    blocks: createBlocks('2-3-1', 4),
    events: [],
    clockSeconds: 0,
    clockStartedAt: null,
    version: 1,
  }
  for (let b = 0; b < 4; b++) {
    match.blocks[b].slots.forEach((slot, i) => {
      const result = placePlayer(match, b, `p${i}`, slot.id)
      if (result.ok) match = result.match
    })
  }
  return match
}

const injure = (m: Match, playerId: string, minute: number, replacementId?: string) => {
  const result = applyEvent(m, players, {
    id: `e-${playerId}`,
    type: 'injury',
    playerId,
    minute,
    replacementId,
  })
  if (!result.ok) throw new Error(result.message)
  return result
}

const total = (m: Match) => Object.values(matchMinutes(m)).reduce((a, b) => a + b, 0)

describe('formations', () => {
  it('has the right number of uniquely named spots for every size', () => {
    for (const [size, list] of Object.entries(FORMATIONS)) {
      for (const formation of list) {
        const slots = buildSlots(formation)
        expect(formationSize(formation)).toBe(Number(size))
        expect(new Set(slots.map((s) => s.id)).size).toBe(Number(size))
      }
    }
  })
})

describe('drag and drop rules', () => {
  it('rejects two players on one spot', () => {
    const result = placePlayer(testMatch(), 0, 'p7', 'ST')
    expect(result).toEqual({ ok: false, reason: 'occupied', occupantId: 'p6' })
  })

  it('moves a player between spots without duplicating them', () => {
    const cleared = removeFromBlock(testMatch(), 0, 'p6')
    const result = placePlayer(cleared, 0, 'p4', 'ST')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(slotOf(result.match.blocks[0], 'p4')).toBe('ST')
    expect(Object.values(result.match.blocks[0].lineup).filter((id) => id === 'p4')).toHaveLength(1)
  })

  it('updates minutes when a player is dragged in or out of a block', () => {
    const off = removeFromBlock(testMatch(), 0, 'p6')
    expect(matchMinutes(off).p6).toBe(30)
    const on = placePlayer(off, 0, 'p7', 'ST')
    expect(on.ok && matchMinutes(on.match).p7).toBe(10)
  })

  it('swaps only when asked to', () => {
    const result = swapInto(testMatch(), 0, 'p4', 'ST')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.match.blocks[0].lineup.ST).toBe('p4')
    expect(result.match.blocks[0].lineup.CM).toBe('p6')
  })

  it('snaps to a nearby spot and rejects open grass', () => {
    const slots = buildSlots('2-3-1')
    const size = { width: 800, height: 400 }
    const st = slots.find((s) => s.id === 'ST')!
    expect(snapSlot(slots, { x: st.x * 800 + 20, y: st.y * 400 - 10 }, size, 70)?.id).toBe('ST')
    expect(snapSlot(slots, { x: 320, y: 200 }, size, 50)).toBeNull()
  })

  it('refuses to stack custom spots', () => {
    const block = testMatch().blocks[0]
    const cm = block.slots.find((s) => s.id === 'CM')!
    expect(moveSpot(block, 'ST', cm.x, cm.y)).toBeNull()
    expect(moveSpot(block, 'GK', 0.5, 0.2)).toBeNull()
    expect(moveSpot(block, 'ST', 0.55, 0.05)?.slots.find((s) => s.id === 'ST')?.zone).toBe(
      'midfield',
    )
  })
})

describe('injury at minute 20 (10 players, 4 blocks)', () => {
  const before = testMatch()
  const { match: after, changes } = injure(before, 'p6', 20)

  it('keeps the minutes already played', () => {
    expect(matchMinutes(after).p6).toBe(20)
    expect(after.blocks.slice(0, 2)).toEqual(before.blocks.slice(0, 2))
  })

  it('puts a bench player in the injured spot for every remaining block', () => {
    const replacement = changes[0].inId!
    expect(['p7', 'p8', 'p9']).toContain(replacement)
    expect(after.blocks[2].lineup.ST).toBe(replacement)
    expect(after.blocks[3].lineup.ST).toBe(replacement)
    expect(matchMinutes(after)[replacement]).toBe(20)
  })

  it('prefers a bench player whose usual position fits', () => {
    expect(changes[0].inId).toBe('p8') // the other striker
  })

  it('keeps the total field minutes unchanged and everyone else untouched', () => {
    expect(total(after)).toBe(total(before))
    for (const id of ['p0', 'p1', 'p2', 'p3', 'p4', 'p5']) expect(matchMinutes(after)[id]).toBe(40)
  })

  it('splits the block when the injury is part-way through', () => {
    const { match } = injure(before, 'p6', 15, 'p7')
    expect(matchMinutes(match).p6).toBe(15)
    expect(matchMinutes(match).p7).toBe(25)
    expect(total(match)).toBe(total(before))
  })

  it('works with 12-minute blocks too', () => {
    const { match } = injure({ ...before, blockMinutes: 12 }, 'p6', 20, 'p7')
    expect(matchMinutes(match).p6).toBe(20)
    expect(matchMinutes(match).p7).toBe(28)
  })

  it('does not let the injured player come back, and can be undone', () => {
    const cleared = removeFromBlock(after, 3, changes[0].inId!)
    expect(placePlayer(cleared, 3, 'p6', 'ST')).toMatchObject({ ok: false, reason: 'injury' })
    expect(replacementCandidates(after, players, 'p5', 25).map((c) => c.player.id)).not.toContain(
      'p6',
    )
    expect(undoLastEvent(after)).toEqual(before)
  })

  it('handles a second injury, including to the replacement, in the same block', () => {
    const first = injure(before, 'p6', 12, 'p7').match
    const second = injure(first, 'p7', 16, 'p8').match
    expect(matchMinutes(second)).toMatchObject({ p6: 12, p7: 4, p8: 24 })
    expect(total(second)).toBe(total(before))
  })

  it('rejects an event recorded earlier than the last one', () => {
    const result = applyEvent(after, players, {
      id: 'x',
      type: 'injury',
      playerId: 'p5',
      minute: 10,
    })
    expect(result.ok).toBe(false)
  })

  it('plays short when nobody is on the bench', () => {
    const result = applyEvent(before, players.slice(0, 7), {
      id: 'x',
      type: 'injury',
      playerId: 'p6',
      minute: 20,
    })
    expect(result.ok && result.match.blocks[3].lineup.ST).toBeUndefined()
  })
})

describe('red card', () => {
  const before = testMatch()
  const result = applyEvent(before, players, {
    id: 'r',
    type: 'red_card',
    playerId: 'p2',
    minute: 20,
    formation: '2-2-1',
  })
  if (!result.ok) throw new Error(result.message)
  const after = result.match

  it('reshapes the remaining blocks for one fewer player', () => {
    expect(after.blocks[1].slots).toHaveLength(7)
    for (const block of after.blocks.slice(2)) {
      expect(block.slots).toHaveLength(6)
      expect(Object.keys(block.lineup)).toHaveLength(6)
      expect(Object.values(block.lineup)).not.toContain('p2')
      expect(block.lineup.GK).toBe('p0')
    }
  })

  it('removes exactly one player-slot of minutes', () => {
    expect(total(after)).toBe(total(before) - 20)
    expect(matchMinutes(after).p2).toBe(20)
  })

  it('does not shrink the team for a card shown to a bench player', () => {
    const bench = applyEvent(before, players, {
      id: 'b',
      type: 'red_card',
      playerId: 'p8',
      minute: 5,
    })
    expect(bench.ok && bench.match.blocks[1].slots).toHaveLength(7)
  })
})

describe('format switching', () => {
  it('keeps players on when growing to 11-a-side and trims when shrinking', () => {
    const eleven = restructureMatch(testMatch(), '4-3-3', 4, 12)
    expect(eleven.blocks[0].slots).toHaveLength(11)
    expect(Object.keys(eleven.blocks[0].lineup)).toHaveLength(7)
    const back = restructureMatch(fillFairly(eleven, players, 0), '2-3-1', 4, 10)
    expect(back.blocks[0].slots).toHaveLength(7)
    expect(Object.keys(back.blocks[0].lineup)).toHaveLength(7)
  })
})

describe('sample season', () => {
  const [u14, u16] = sampleSeason()
  const stats = seasonStats(u14.matches, u14.players)

  it('matches the totals on the prototype season report', () => {
    expect(u14.players.map((p) => stats[p.id].totalMinutes)).toEqual([
      240, 204, 192, 180, 180, 168, 156, 144, 120, 96,
    ])
  })

  it('has a zone breakdown that adds up to blocks played', () => {
    for (const s of Object.values(stats)) {
      expect(s.zoneBlocks.defense + s.zoneBlocks.midfield + s.zoneBlocks.attack).toBe(s.blocks)
      expect(s.blocks * 12).toBe(s.totalMinutes)
    }
  })

  it('fills every spot in completed games, 7- and 11-a-side', () => {
    for (const data of [u14, u16]) {
      for (const m of data.matches.filter((x) => x.status === 'completed')) {
        for (const block of m.blocks) {
          expect(new Set(Object.values(block.lineup)).size).toBe(data.team.format)
        }
      }
    }
  })
})
