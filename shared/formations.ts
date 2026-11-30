import type { Slot, Zone } from './types.js'

/**
 * Formations are written defense-midfield-attack and exclude the goalkeeper.
 * Keys are the number of players on the field, including sizes used after red cards.
 */
export const FORMATIONS: Record<number, string[]> = {
  11: ['4-3-3', '4-4-2', '3-5-2'],
  10: ['4-4-1', '4-3-2', '3-4-2'],
  9: ['3-3-2', '4-3-1', '3-4-1'],
  8: ['3-3-1', '3-2-2'],
  7: ['2-3-1', '3-2-1', '2-2-2'],
  6: ['2-2-1', '2-1-2', '3-1-1'],
  5: ['2-1-1', '1-2-1'],
}

const LINE_X: Record<Zone, number> = { defense: 0.29, midfield: 0.52, attack: 0.87 }

const LINE_LABELS: Record<Zone, Record<number, string[]>> = {
  defense: {
    1: ['CB'],
    2: ['CB', 'CB'],
    3: ['LB', 'CB', 'RB'],
    4: ['LB', 'CB', 'CB', 'RB'],
  },
  midfield: {
    1: ['CM'],
    2: ['CM', 'CM'],
    3: ['LM', 'CM', 'RM'],
    4: ['LM', 'CM', 'CM', 'RM'],
    5: ['LM', 'CM', 'CM', 'CM', 'RM'],
  },
  attack: {
    1: ['ST'],
    2: ['ST', 'ST'],
    3: ['LW', 'ST', 'RW'],
  },
}

/** Vertical positions for a line of n players: 0 is the left touchline, 1 the right. */
const LINE_Y: Record<number, number[]> = {
  1: [0.5],
  2: [0.22, 0.78],
  3: [0.13, 0.5, 0.87],
  4: [0.03, 0.345, 0.655, 0.97],
  5: [0, 0.25, 0.5, 0.75, 1],
}

/** Every position label a player can usually play or ask to try. */
export const POSITIONS: Record<string, string> = {
  GK: 'Goalkeeper',
  CB: 'Center back',
  LB: 'Left back',
  RB: 'Right back',
  CM: 'Center midfield',
  LM: 'Left midfield',
  RM: 'Right midfield',
  LW: 'Left wing',
  RW: 'Right wing',
  ST: 'Striker',
}

export function positionZone(label: string): Zone {
  if (['GK', 'CB', 'LB', 'RB'].includes(label)) return 'defense'
  if (['LW', 'RW', 'ST'].includes(label)) return 'attack'
  return 'midfield'
}

export const KEEPER_SLOT_ID = 'GK'

export function buildSlots(formation: string): Slot[] {
  const [d, m, a] = formation.split('-').map(Number)
  const small = formationSize(formation) <= 7
  const slots: Slot[] = [
    { id: KEEPER_SLOT_ID, label: 'GK', x: 0.08, y: 0.5, zone: 'defense' },
  ]
  const lines: [Zone, number][] = [
    ['defense', d],
    ['midfield', m],
    ['attack', a],
  ]
  const used: Record<string, number> = {}
  for (const [zone, count] of lines) {
    for (let i = 0; i < count; i++) {
      const flank = i === 0 || i === count - 1
      // Small-sided midfield threes push their wide players up as wingers.
      const winger = small && zone === 'midfield' && count === 3 && flank
      const label = winger ? (i === 0 ? 'LW' : 'RW') : LINE_LABELS[zone][count][i]
      used[label] = (used[label] ?? 0) + 1
      const x = winger ? 0.71 : LINE_X[zone] + (zone !== 'attack' && count >= 4 && flank ? 0.03 : 0)
      slots.push({
        id: used[label] > 1 ? `${label}${used[label]}` : label,
        label,
        x,
        y: LINE_Y[count][i],
        zone: zoneForX(x),
      })
    }
  }
  return slots
}

export function defaultFormation(size: number): string {
  return FORMATIONS[size][0]
}

export function formationSize(formation: string): number {
  return 1 + formation.split('-').reduce((sum, n) => sum + Number(n), 0)
}

/** Zone for a custom spot, based on how far up the field it is. */
export function zoneForX(x: number): Zone {
  if (x < 0.4) return 'defense'
  if (x < 0.66) return 'midfield'
  return 'attack'
}
