import { readFileSync } from 'node:fs'
import pg from 'pg'

export const LOCAL_URL = 'postgres://minutes:minutes@localhost:5433/minutes'
export const databaseUrl = process.env.DATABASE_URL || LOCAL_URL
export const isLocalDatabase = ['localhost', '127.0.0.1'].includes(new URL(databaseUrl).hostname)

// Return DATE columns as plain 'YYYY-MM-DD' strings, with no time-zone shifting.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

function sslOptions(): pg.PoolConfig['ssl'] {
  if (isLocalDatabase) return false
  const caPath = process.env.DATABASE_CA
  if (!caPath) {
    throw new Error(
      'DATABASE_CA must point to the AWS RDS certificate bundle for a remote database (see README).',
    )
  }
  return { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true }
}

export const pool = new pg.Pool({
  connectionString: databaseUrl,
  ssl: sslOptions(),
  max: 10,
  connectionTimeoutMillis: 8000,
})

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
