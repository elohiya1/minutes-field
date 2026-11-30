import type { AddressInfo } from 'node:net'
import { expect, test } from 'vitest'
import { createApp } from '../server/app'

async function status(app: ReturnType<typeof createApp>, passcode?: string) {
  const server = app.listen(0)
  const { port } = server.address() as AddressInfo
  // An unknown route answers from the passcode check onwards, without the database.
  const response = await fetch(`http://127.0.0.1:${port}/api/nothing`, {
    headers: passcode ? { 'x-passcode': passcode } : {},
  })
  server.close()
  return response.status
}

test('a hosted copy serves nothing until a passcode is set', async () => {
  expect(await status(createApp({ passcode: '', requirePasscode: true }))).toBe(503)
})

test('the passcode is needed, and the right one gets through', async () => {
  const app = createApp({ passcode: 'open-sesame', requirePasscode: true })
  expect(await status(app)).toBe(401)
  expect(await status(app, 'wrong')).toBe(401)
  expect(await status(app, 'open-sesame')).toBe(404)
})
