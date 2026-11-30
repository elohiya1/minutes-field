/**
 * Create the tables and load the sample season.
 *   npm run db:setup              create tables, seed only if the database is empty
 *   npm run db:reset              drop everything first (local databases only)
 *   npm run db:reset -- --force-remote   also allow a remote database
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { sampleSeason } from '../shared/seed.js'
import { databaseUrl, isLocalDatabase, pool, transaction } from './db.js'
import { insertMatch, insertPlayer, insertTeam } from './repo.js'

const reset = process.argv.includes('--reset')
const forceRemote = process.argv.includes('--force-remote')

async function main() {
  const { hostname, pathname } = new URL(databaseUrl)
  console.log(`Database: ${hostname}${pathname}`)
  if (reset && !isLocalDatabase && !forceRemote) {
    throw new Error(
      'Refusing to erase a remote database. Add --force-remote if you really mean to.',
    )
  }

  await transaction(async (db) => {
    if (reset) {
      await db.query(
        `DROP TABLE IF EXISTS match_events, lineup_assignments, match_blocks, matches,
                              players, teams`,
      )
      console.log('Dropped existing tables.')
    }
    await db.query(readFileSync(path.join(import.meta.dirname, 'schema.sql'), 'utf8'))

    const { rows } = await db.query('SELECT count(*)::int AS n FROM teams')
    if (rows[0].n > 0) {
      console.log('Data already present; left it unchanged.')
      return
    }
    for (const [i, data] of sampleSeason().entries()) {
      await insertTeam(db, data.team, i)
      for (const player of data.players) await insertPlayer(db, player)
      for (const match of data.matches) await insertMatch(db, match)
    }
    console.log('Loaded the sample season.')
  })
}

main()
  .catch((error) => {
    console.error(error.message || error)
    process.exitCode = 1
  })
  .finally(() => pool.end())
