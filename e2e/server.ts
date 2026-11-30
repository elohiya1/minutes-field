import pg from 'pg'
import { TEST_DATABASE_URL } from './env'

const admin = new pg.Client({
  connectionString: TEST_DATABASE_URL.replace(/minutes_test$/, 'minutes'),
})
await admin.connect()
const found = await admin.query(`SELECT 1 FROM pg_database WHERE datname = 'minutes_test'`)
if (!found.rowCount) await admin.query('CREATE DATABASE minutes_test')
await admin.end()

process.env.DATABASE_URL = TEST_DATABASE_URL
process.env.APP_PASSCODE = ''
const { createApp } = await import('../server/app')
createApp().listen(3105)
