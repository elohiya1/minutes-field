/**
 * The pre-loaded sample season. Northside FC's names, dates and per-game minutes match
 * the Figma prototype; lineups are generated so those minutes add up exactly.
 */
import { buildSlots } from './formations.js'
import { createBlocks, fillFairly, placePlayer } from './plan.js'
import { seasonMinutesMap, seasonStats } from './stats.js'
import type { Block, Feeling, Lineup, Match, MatchStatus, Player, Team, TeamData } from './types.js'

type Roster = [
  key: string,
  number: number,
  name: string,
  positions: string[],
  feeling?: Feeling,
  wants?: string,
]

const makePlayers = (teamId: string, roster: Roster[]): Player[] =>
  roster.map(([key, number, name, positions, feeling = 'good', wants]) => ({
    id: `${teamId}-${key}`,
    teamId,
    name,
    number,
    position: positions[0],
    feeling,
    requestedPosition: wants ?? null,
    photo: null,
  }))

type MatchInfo = Pick<Match, 'opponent' | 'date'> & Partial<Match>

const makeMatch = (team: Team, id: string, info: MatchInfo, status: MatchStatus): Match => ({
  id,
  teamId: team.id,
  kickoff: '10:00 AM',
  venue: 'Riverside Park · Field 2',
  home: true,
  status,
  scoreFor: 0,
  scoreAgainst: 0,
  blockMinutes: team.blockMinutes,
  blocks: createBlocks(team.formation, team.blockCount),
  events: [],
  clockSeconds: status === 'completed' ? team.blockCount * team.blockMinutes * 60 : 0,
  clockStartedAt: null,
  version: 1,
  ...info,
})

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items]
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  )
}

/**
 * Turn "blocks per player" into lineups: each block takes the players with the most
 * blocks still owed, then seats them where they are most at home.
 */
function lineupsFor(
  formation: string,
  blockCount: number,
  owed: Map<string, number>,
  likes: Map<string, string[]>,
): Block[] {
  const slots = buildSlots(formation)
  const remaining = new Map(owed)
  return Array.from({ length: blockCount }, (_, blockIndex) => {
    const on = [...remaining.entries()]
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, slots.length)
      .map(([id]) => id)
    for (const id of on) remaining.set(id, remaining.get(id)! - 1)

    const cost = (id: string, i: number) => {
      const wanted = likes.get(id)!
      const rank = wanted.indexOf(slots[i].label)
      if (rank >= 0) return rank
      if (slots[i].label === 'GK' || wanted[0] === 'GK') return 100
      return buildSlots(formation).some((s) => s.label === wanted[0] && s.zone === slots[i].zone)
        ? 4
        : 8 + (blockIndex % 2)
    }
    const lineup: Lineup = {}
    if (on.length <= 7) {
      let best = on
      let bestCost = Infinity
      for (const order of permutations(on)) {
        const total = order.reduce((sum, id, i) => sum + cost(id, i), 0)
        if (total < bestCost) {
          best = order
          bestCost = total
        }
      }
      best.forEach((id, i) => (lineup[slots[i].id] = id))
    } else {
      // Too many permutations for 11-a-side: seat the best-fitting pairs first.
      const pairs = on
        .flatMap((id) => slots.map((_, i) => ({ id, i, c: cost(id, i) })))
        .sort((a, b) => a.c - b.c)
      const seated = new Set<string>()
      for (const { id, i } of pairs) {
        if (seated.has(id) || lineup[slots[i].id]) continue
        lineup[slots[i].id] = id
        seated.add(id)
      }
    }
    return { formation, slots, lineup }
  })
}

function northside(): TeamData {
  const team: Team = {
    id: 'nsfc-u14',
    name: 'Northside FC',
    code: 'NSFC',
    ageGroup: 'U14 Mixed',
    season: 'Fall 2026',
    format: 7,
    blockMinutes: 12,
    blockCount: 4,
    formation: '2-3-1',
  }
  const roster: Roster[] = [
    ['alex', 1, 'Alex Morgan', ['GK']],
    ['jordan', 4, 'Jordan Lee', ['CB']],
    ['casey', 5, 'Casey Brooks', ['CB', 'CM'], 'good', 'ST'],
    ['taylor', 8, 'Taylor Reed', ['CM', 'CB']],
    ['jamie', 9, 'Jamie Ellis', ['ST', 'RW']],
    ['sam', 11, 'Sam Rivera', ['LW', 'RW']],
    ['riley', 7, 'Riley Chen', ['RW', 'LW'], 'tired'],
    ['quinn', 6, 'Quinn Davis', ['CM', 'CB'], 'sore'],
    ['cameron', 10, 'Cameron Scott', ['ST', 'LW', 'RW'], 'good', 'ST'],
    ['avery', 3, 'Avery Patel', ['CM', 'LW'], 'good', 'LW'],
  ]
  const players = makePlayers(team.id, roster)
  const likes = new Map(roster.map(([key, , , positions]) => [`${team.id}-${key}`, positions]))
  const id = (key: string) => `${team.id}-${key}`

  // Minutes per game, in roster order, as shown on the prototype's season report.
  const games: [string, string, boolean, number, number, number[]][] = [
    ['2026-10-03', 'Eastgate', true, 3, 1, [48, 48, 36, 36, 36, 36, 24, 24, 24, 24]],
    ['2026-10-10', 'Lakeview', false, 1, 1, [48, 36, 48, 36, 36, 24, 36, 24, 24, 24]],
    ['2026-10-17', 'Pinecrest', true, 2, 0, [48, 36, 36, 36, 48, 36, 24, 36, 24, 12]],
    ['2026-10-24', 'Harbor United', false, 0, 2, [48, 48, 36, 36, 24, 36, 36, 24, 24, 24]],
    ['2026-10-31', 'Summit', true, 4, 2, [48, 36, 36, 36, 36, 36, 36, 36, 24, 12]],
  ]
  const completed = games.map(([date, opponent, home, scoreFor, scoreAgainst, minutes], i) => {
    const match = makeMatch(
      team,
      `${team.id}-m${i + 1}`,
      { date, opponent, home, scoreFor, scoreAgainst },
      'completed',
    )
    const owed = new Map(players.map((p, j) => [p.id, minutes[j] / team.blockMinutes]))
    match.blocks = lineupsFor(team.formation, team.blockCount, owed, likes)
    return match
  })

  // The prototype's draft: the same starting seven in every block, ready to be rotated.
  let westfield = makeMatch(
    team,
    `${team.id}-m6`,
    { date: '2026-11-14', opponent: 'Westfield' },
    'planned',
  )
  const starters: [string, string][] = [
    ['alex', 'GK'],
    ['jordan', 'CB'],
    ['casey', 'CB2'],
    ['taylor', 'CM'],
    ['sam', 'LW'],
    ['riley', 'RW'],
    ['jamie', 'ST'],
  ]
  westfield.blocks.forEach((_, block) => {
    for (const [key, slot] of starters) {
      const result = placePlayer(westfield, block, id(key), slot)
      if (result.ok) westfield = result.match
    }
  })

  // A rotated 4 × 10-minute plan for the "injury at minute 20" test: Quinn sits out the
  // last two blocks, so one bench player can cover any outfield spot from minute 20.
  let oakwood = makeMatch(
    team,
    `${team.id}-m7`,
    { date: '2026-11-21', opponent: 'Oakwood Rovers', blockMinutes: 10, kickoff: '11:30 AM' },
    'planned',
  )
  // Spots in order: CB, CB2, CM, LW, RW, ST (Alex is in goal throughout).
  const rotation = [
    ['casey', 'quinn', 'taylor', 'sam', 'riley', 'cameron'],
    ['jordan', 'quinn', 'avery', 'sam', 'riley', 'jamie'],
    ['casey', 'jordan', 'taylor', 'cameron', 'avery', 'jamie'],
    ['casey', 'jordan', 'avery', 'sam', 'riley', 'cameron'],
  ]
  rotation.forEach((names, block) => {
    const spots = ['GK', 'CB', 'CB2', 'CM', 'LW', 'RW', 'ST']
    ;['alex', ...names].forEach((key, i) => {
      const result = placePlayer(oakwood, block, id(key), spots[i])
      if (result.ok) oakwood = result.match
    })
  })

  const later = [
    makeMatch(
      team,
      `${team.id}-m8`,
      { date: '2026-12-05', opponent: 'Brookside FC', home: false, venue: 'Brookside Fields' },
      'planned',
    ),
    makeMatch(
      team,
      `${team.id}-m9`,
      { date: '2026-12-12', opponent: 'Hillcrest City' },
      'planned',
    ),
  ]
  return { team, players, matches: [...completed, westfield, oakwood, ...later] }
}

/** A second squad so the 11-a-side field has real data to show. */
function northsideEleven(): TeamData {
  const team: Team = {
    id: 'nsfc-u16',
    name: 'Northside FC U16',
    code: 'NS16',
    ageGroup: 'U16 Mixed',
    season: 'Fall 2026',
    format: 11,
    blockMinutes: 12,
    blockCount: 4,
    formation: '4-3-3',
  }
  const roster: Roster[] = [
    ['morgan', 1, 'Morgan Hale', ['GK']],
    ['devon', 2, 'Devon Park', ['RB', 'CB']],
    ['rowan', 3, 'Rowan Diaz', ['LB', 'CB']],
    ['emery', 4, 'Emery Fox', ['CB']],
    ['hayden', 5, 'Hayden Cole', ['CB', 'CM']],
    ['parker', 6, 'Parker Singh', ['CM', 'CB']],
    ['reese', 7, 'Reese Nguyen', ['RW', 'RM']],
    ['skyler', 8, 'Skyler James', ['CM', 'LM']],
    ['dakota', 9, 'Dakota Ruiz', ['ST']],
    ['finley', 10, 'Finley Ward', ['CM', 'ST']],
    ['harper', 11, 'Harper Kim', ['LW', 'LM']],
    ['kendall', 12, 'Kendall Moss', ['CB', 'LB']],
    ['lennon', 14, 'Lennon Price', ['CM', 'RM'], 'tired'],
    ['marlow', 15, 'Marlow Grant', ['ST', 'LW']],
    ['sage', 16, 'Sage Bennett', ['RB', 'RW'], 'good', 'RW'],
  ]
  const players = makePlayers(team.id, roster)
  const likes = new Map(roster.map(([key, , , positions]) => [`${team.id}-${key}`, positions]))
  const games: [string, string][] = [
    ['2026-10-18', 'Ridgeway'],
    ['2026-11-01', 'Fairmount'],
    ['2026-11-08', 'Kingsley'],
  ]
  const completed = games.map(([date, opponent], g) => {
    const match = makeMatch(
      team,
      `${team.id}-m${g + 1}`,
      { date, opponent, scoreFor: 2, scoreAgainst: g },
      'completed',
    )
    // 44 player-blocks: the keeper plays all four, the other 14 rotate through the rest.
    const owed = new Map(
      players.map((p, i) => [p.id, i === 0 ? 4 : (i - 1 + g * 5) % 14 < 12 ? 3 : 2]),
    )
    match.blocks = lineupsFor(team.formation, team.blockCount, owed, likes)
    return match
  })
  let next = makeMatch(
    team,
    `${team.id}-m4`,
    { date: '2026-11-15', opponent: 'Ashford', kickoff: '1:00 PM' },
    'planned',
  )
  const season = seasonMinutesMap(seasonStats(completed, players))
  next.blocks.forEach((_, block) => (next = fillFairly(next, players, block, season)))
  return { team, players, matches: [...completed, next] }
}

export const sampleSeason = (): TeamData[] => [northside(), northsideEleven()]
