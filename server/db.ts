import { readFileSync } from 'node:fs'
import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'

export const LOCAL_URL = 'postgres://minutes:minutes@localhost:5433/minutes'
export const databaseUrl = process.env.DATABASE_URL || LOCAL_URL
export const isLocalDatabase = ['localhost', '127.0.0.1'].includes(new URL(databaseUrl).hostname)

// Return DATE columns as plain 'YYYY-MM-DD' strings, with no time-zone shifting.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

function sslOptions(): pg.PoolConfig['ssl'] {
  if (isLocalDatabase) return false
  const ca = process.env.DATABASE_CA
  if (!ca) {
    throw new Error(
      'DATABASE_CA must hold the AWS RDS certificate, or the path to it, for a remote database (see README).',
    )
  }
  // A path on a computer; the certificate text itself on a host with no such file.
  const text = ca.includes('BEGIN CERTIFICATE') ? ca : readFileSync(ca, 'utf8')
  return { ca: text, rejectUnauthorized: true }
}

const onVercel = Boolean(process.env.VERCEL)

export const pool = new pg.Pool({
  connectionString: databaseUrl,
  ssl: sslOptions(),
  // Vercel can run several copies of the server, so each one holds fewer connections.
  max: onVercel ? 5 : 10,
  idleTimeoutMillis: onVercel ? 5000 : 10_000,
  connectionTimeoutMillis: 8000,
})
// Lets Vercel close idle connections before it pauses the server.
if (onVercel) attachDatabasePool(pool)

// An idle connection dropping (e.g. RDS maintenance) must not crash the server.
pool.on('error', (error) => console.error('Database connection error:', error.message))

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
