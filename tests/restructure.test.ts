import { describe, expect, it } from 'vitest'
import { restructureMatch, setFormation } from '../shared/plan'
import { sampleSeason } from '../shared/seed'

describe('changing only the block structure', () => {
  const match = sampleSeason()[0].matches.find((m) => m.opponent === 'Westfield')!
  const custom = setFormation(match, [1], '3-2-1')

  it('keeps each block’s own formation', () => {
    const changed = restructureMatch(custom, null, 5, 10)
    expect(changed.blocks.map((b) => b.formation)).toEqual([
      '2-3-1',
      '3-2-1',
      '2-3-1',
      '2-3-1',
      '2-3-1',
    ])
    expect(changed.blocks[1]).toEqual(custom.blocks[1])
    expect(changed.blocks[4].lineup).toEqual({})
  })
})
