import { createApp } from './app.js'

const port = Number(process.env.PORT) || 3001

createApp().listen(port, '0.0.0.0', () => {
  console.log(`Minutes Field API listening on http://localhost:${port}`)
  if (!process.env.APP_PASSCODE) {
    console.log('No APP_PASSCODE set: anyone who can reach this port can edit the data.')
  }
})
