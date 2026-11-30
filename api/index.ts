/** The API as a Vercel Function. vercel.json sends every /api request here. */
import { createApp } from '../server/app.js'

export default createApp()
