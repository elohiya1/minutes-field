import { createHash, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import express, { type ErrorRequestHandler } from 'express'
import { pool, transaction } from './db.js'
import * as repo from './repo.js'
import * as validate from './validate.js'

const digest = (s: string) => createHash('sha256').update(s).digest()

export function createApp({
  passcode = process.env.APP_PASSCODE ?? '',
  /** A copy on the internet must never serve team data without a passcode. */
  requirePasscode = Boolean(process.env.VERCEL),
} = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '2mb' }))

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1')
    res.json({ ok: true })
  })

  // Shared passcode: optional on your own computer, required once hosted.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (requirePasscode && !passcode) {
      return void res.status(503).json({ error: 'The server needs APP_PASSCODE to be set.' })
    }
    if (!passcode || timingSafeEqual(digest(req.get('x-passcode') ?? ''), digest(passcode))) {
      return next()
    }
    res.status(401).json({ error: 'Passcode required' })
  })

  app.get('/api/teams', async (_req, res) => {
    res.json(await repo.listTeams())
  })

  app.get('/api/teams/:id', async (req, res) => {
    res.json(await repo.getTeamData(req.params.id))
  })

  app.put('/api/teams/:id', async (req, res) => {
    const team = validate.team(req.body?.team)
    if (team.id !== req.params.id) throw new validate.Invalid('Team id does not match')
    const matches = Array.isArray(req.body.matches) ? req.body.matches.map(validate.match) : []
    await repo.saveTeam(team, matches)
    res.json(await repo.getTeamData(team.id))
  })

  app.post('/api/players', async (req, res) => {
    await repo.insertPlayer(pool, validate.player(req.body))
    res.status(201).json({ ok: true })
  })

  app.put('/api/players', async (req, res) => {
    if (!Array.isArray(req.body)) throw new validate.Invalid('Expected a list of players')
    await repo.updatePlayers(req.body.map(validate.player))
    res.json({ ok: true })
  })

  app.delete('/api/players/:id', async (req, res) => {
    await repo.archivePlayer(req.params.id)
    res.json({ ok: true })
  })

  app.post('/api/matches', async (req, res) => {
    const match = validate.match(req.body)
    await transaction((db) => repo.insertMatch(db, { ...match, version: 1 }))
    res.status(201).json({ version: 1 })
  })

  app.put('/api/matches/:id', async (req, res) => {
    const match = validate.match(req.body)
    if (match.id !== req.params.id) throw new validate.Invalid('Match id does not match')
    const version = await transaction((db) => repo.saveMatch(db, match))
    res.json({ version })
  })

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' })
  })

  const dist = path.resolve(import.meta.dirname, '../dist')
  if (existsSync(dist)) app.use(express.static(dist))

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof validate.Invalid) return void res.status(400).json({ error: error.message })
    if (error instanceof repo.NotFound) return void res.status(404).json({ error: error.message })
    if (error instanceof repo.Conflict) return void res.status(409).json({ error: error.message })
    if (error.code === '23505') {
      const message = String(error.constraint).includes('number')
        ? 'Another player already has that shirt number.'
        : 'That would create a duplicate.'
      return void res.status(400).json({ error: message })
    }
    if (error.code?.startsWith?.('23')) {
      return void res.status(400).json({ error: 'The database rejected that change.' })
    }
    if (error.type === 'entity.too.large') {
      return void res.status(413).json({ error: 'That upload is too large.' })
    }
    if (error.type === 'entity.parse.failed') {
      return void res.status(400).json({ error: 'Invalid request' })
    }
    console.error(error)
    res.status(500).json({ error: 'The server could not reach the database.' })
  }
  app.use(onError)
  return app
}
