/** All SQL lives here. Every query is parameterised. */
import type pg from 'pg'
import type { Block, Match, MatchEvent, Player, Team, TeamData } from '../shared/types.js'
import { pool, transaction } from './db.js'

type Db = pg.Pool | pg.PoolClient

import { Conflict, NotFound } from './errors.js'
export { Conflict, NotFound }

const toTeam = (r: any): Team => ({
  id: r.id,
  name: r.name,
  code: r.code,
  ageGroup: r.age_group,
  season: r.season,
  format: r.format,
  blockMinutes: r.block_minutes,
  blockCount: r.block_count,
  formation: r.formation,
})

const toPlayer = (r: any): Player => ({
  id: r.id,
  teamId: r.team_id,
  name: r.name,
  number: r.number,
  position: r.position,
  feeling: r.feeling,
  requestedPosition: r.requested_position,
  photo: r.photo,
})

export async function listTeams(db: Db = pool): Promise<Team[]> {
  const { rows } = await db.query('SELECT * FROM teams ORDER BY sort_order, name')
  return rows.map(toTeam)
}

export async function getTeamData(teamId: string): Promise<TeamData> {
  // One transaction so the whole snapshot is consistent.
  return transaction(async (db) => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    const team = await db.query('SELECT * FROM teams WHERE id = $1', [teamId])
    if (!team.rows[0]) throw new NotFound('Team not found')
    // Archived players stay in the data so past games still show who played.
    const players = await db.query(
      'SELECT * FROM players WHERE team_id = $1 ORDER BY number, name',
      [teamId],
    )
    const matches = await db.query(
      'SELECT * FROM matches WHERE team_id = $1 ORDER BY played_on, id',
      [teamId],
    )
    const ids = matches.rows.map((m) => m.id)
    const blocks = await db.query(
      'SELECT * FROM match_blocks WHERE match_id = ANY($1) ORDER BY block_index',
      [ids],
    )
    const lineups = await db.query('SELECT * FROM lineup_assignments WHERE match_id = ANY($1)', [
      ids,
    ])
    const events = await db.query(
      'SELECT * FROM match_events WHERE match_id = ANY($1) ORDER BY seq',
      [ids],
    )

    return {
      team: toTeam(team.rows[0]),
      players: players.rows.map((r) => ({ ...toPlayer(r), archived: !r.active })),
      matches: matches.rows.map(
        (m): Match => ({
          id: m.id,
          teamId: m.team_id,
          opponent: m.opponent,
          date: m.played_on,
          kickoff: m.kickoff,
          venue: m.venue,
          home: m.home,
          status: m.status,
          scoreFor: m.score_for,
          scoreAgainst: m.score_against,
          blockMinutes: m.block_minutes,
          clockSeconds: m.clock_seconds,
          clockStartedAt: m.clock_started_at?.toISOString() ?? null,
          version: m.version,
          blocks: blocks.rows
            .filter((b) => b.match_id === m.id)
            .map(
              (b): Block => ({
                formation: b.formation,
                slots: b.slots,
                lineup: Object.fromEntries(
                  lineups.rows
                    .filter((a) => a.match_id === m.id && a.block_index === b.block_index)
                    .map((a) => [a.slot_id, a.player_id]),
                ),
              }),
            ),
          events: events.rows
            .filter((e) => e.match_id === m.id)
            .map(
              (e): MatchEvent => ({
                id: e.id,
                type: e.type,
                minute: e.minute,
                blockIndex: e.block_index,
                playerId: e.player_id,
                replacementId: e.replacement_id,
                position: e.position_label ? { label: e.position_label, zone: e.zone } : null,
                before: e.blocks_before,
              }),
            ),
        }),
      ),
    }
  })
}

export async function insertTeam(db: Db, t: Team, sortOrder: number) {
  await db.query(
    `INSERT INTO teams (id, name, code, age_group, season, format, block_minutes,
                        block_count, formation, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [t.id, t.name, t.code, t.ageGroup, t.season, t.format, t.blockMinutes, t.blockCount,
      t.formation, sortOrder],
  )
}

export async function insertPlayer(db: Db, p: Player) {
  await db.query(
    `INSERT INTO players (id, team_id, name, number, position, feeling, requested_position, photo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [p.id, p.teamId, p.name, p.number, p.position, p.feeling, p.requestedPosition, p.photo],
  )
}

export async function updatePlayers(players: Player[]) {
  await transaction(async (db) => {
    for (const p of players) {
      const result = await db.query(
        `UPDATE players SET name = $3, number = $4, position = $5, feeling = $6,
                requested_position = $7, photo = $8
         WHERE id = $1 AND team_id = $2`,
        [p.id, p.teamId, p.name, p.number, p.position, p.feeling, p.requestedPosition, p.photo],
      )
      if (!result.rowCount) throw new NotFound('Player not found')
    }
  })
}

/** Take a player off the roster. Played games keep them; upcoming plans do not. */
export async function archivePlayer(playerId: string) {
  await transaction(async (db) => {
    const found = await db.query('UPDATE players SET active = false WHERE id = $1', [playerId])
    if (!found.rowCount) throw new NotFound('Player not found')
    const touched = await db.query(
      `DELETE FROM lineup_assignments a USING matches m
       WHERE a.match_id = m.id AND m.status = 'planned' AND a.player_id = $1
       RETURNING a.match_id`,
      [playerId],
    )
    await db.query('UPDATE matches SET version = version + 1 WHERE id = ANY($1)', [
      [...new Set(touched.rows.map((r) => r.match_id))],
    ])
  })
}

/** One statement per table, so a save stays quick when the database is far away. */
async function writeMatchChildren(db: pg.PoolClient, m: Match) {
  await db.query(
    `INSERT INTO match_blocks (match_id, block_index, formation, slots)
     SELECT $1, b.block_index, b.formation, b.slots
     FROM jsonb_to_recordset($2::jsonb)
       AS b(block_index smallint, formation text, slots jsonb)`,
    [m.id, JSON.stringify(m.blocks.map((b, i) => ({
      block_index: i, formation: b.formation, slots: b.slots,
    })))],
  )

  const assignments = m.blocks.flatMap((b, i) =>
    Object.entries(b.lineup).map(([slot_id, player_id]) => ({ block_index: i, slot_id, player_id })),
  )
  // The join rejects players from another team.
  const inserted = await db.query(
    `INSERT INTO lineup_assignments (match_id, block_index, slot_id, player_id)
     SELECT $1, a.block_index, a.slot_id, p.id
     FROM jsonb_to_recordset($2::jsonb)
       AS a(block_index smallint, slot_id text, player_id text)
     JOIN players p ON p.id = a.player_id AND p.team_id = $3`,
    [m.id, JSON.stringify(assignments), m.teamId],
  )
  if (inserted.rowCount !== assignments.length) {
    throw new NotFound('A player in this lineup is not on the team')
  }

  if (!m.events.length) return
  await db.query(
    `INSERT INTO match_events (match_id, id, seq, type, minute, block_index, player_id,
                               replacement_id, position_label, zone, blocks_before)
     SELECT $1, e.id, e.seq, e.type, e.minute, e.block_index, e.player_id,
            e.replacement_id, e.position_label, e.zone, e.blocks_before
     FROM jsonb_to_recordset($2::jsonb)
       AS e(id text, seq smallint, type text, minute smallint, block_index smallint,
            player_id text, replacement_id text, position_label text, zone text,
            blocks_before jsonb)`,
    [m.id, JSON.stringify(m.events.map((e, seq) => ({
      id: e.id,
      seq,
      type: e.type,
      minute: e.minute,
      block_index: e.blockIndex,
      player_id: e.playerId,
      replacement_id: e.replacementId,
      position_label: e.position?.label ?? null,
      zone: e.position?.zone ?? null,
      blocks_before: e.before,
    })))],
  )
}

export async function insertMatch(db: pg.PoolClient, m: Match) {
  await db.query(
    `INSERT INTO matches (id, team_id, opponent, played_on, kickoff, venue, home, status,
       score_for, score_against, block_minutes, clock_seconds, clock_started_at, version)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [m.id, m.teamId, m.opponent, m.date, m.kickoff, m.venue, m.home, m.status, m.scoreFor,
      m.scoreAgainst, m.blockMinutes, m.clockSeconds, m.clockStartedAt, m.version],
  )
  await writeMatchChildren(db, m)
}

/**
 * Replace a match with the given state. Fails if someone else saved it since it was
 * loaded, so a second device can never silently overwrite the first.
 */
export async function saveMatch(db: pg.PoolClient, m: Match): Promise<number> {
  const result = await db.query(
    `UPDATE matches SET opponent = $4, played_on = $5, kickoff = $6, venue = $7, home = $8,
       status = $9, score_for = $10, score_against = $11, block_minutes = $12,
       clock_seconds = $13, clock_started_at = $14, version = version + 1
     WHERE id = $1 AND team_id = $2 AND version = $3
     RETURNING version`,
    [m.id, m.teamId, m.version, m.opponent, m.date, m.kickoff, m.venue, m.home, m.status,
      m.scoreFor, m.scoreAgainst, m.blockMinutes, m.clockSeconds, m.clockStartedAt],
  )
  if (!result.rows[0]) throw new Conflict('This match was changed on another device')
  await db.query('DELETE FROM match_blocks WHERE match_id = $1', [m.id])
  await db.query('DELETE FROM match_events WHERE match_id = $1', [m.id])
  await writeMatchChildren(db, m)
  return result.rows[0].version
}

/** Change team settings together with the upcoming plans they reshape. */
export async function saveTeam(team: Team, matches: Match[]) {
  await transaction(async (db) => {
    const result = await db.query(
      `UPDATE teams SET format = $2, block_minutes = $3, block_count = $4, formation = $5
       WHERE id = $1`,
      [team.id, team.format, team.blockMinutes, team.blockCount, team.formation],
    )
    if (!result.rowCount) throw new NotFound('Team not found')
    for (const m of matches) {
      if (m.teamId !== team.id) throw new NotFound('Match is not on this team')
      await saveMatch(db, m)
    }
  })
}
