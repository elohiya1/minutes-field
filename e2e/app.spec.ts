/** One section per technical requirement. */
import { execFileSync } from 'node:child_process'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { TEST_DATABASE_URL } from './env'

const errors: string[] = []

test.beforeEach(async ({ page }) => {
  execFileSync('npx', ['tsx', 'server/setup.ts', '--reset'], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  })
  errors.length = 0
  await page.addInitScript(() => localStorage.setItem('minutes-field.tutorial-seen', '1'))
  page.on('pageerror', (e) => errors.push(e.message))
})

test.afterEach(() => expect(errors).toEqual([]))

const WESTFIELD = 'nsfc-u14-m6'
const OAKWOOD = 'nsfc-u14-m7'
const BROOKSIDE = 'nsfc-u14-m8'
const id = (key: string) => `nsfc-u14-${key}`

const spot = (page: Page, slot: string) => page.locator(`.pitch [data-slot="${slot}"]`)
const marker = (page: Page, key: string) => page.locator(`.pitch [data-player="${id(key)}"]`)
const squad = (page: Page, key: string) => page.locator(`[data-squad="${id(key)}"]`)
const saved = (page: Page) => expect(page.locator('.save-status').first()).toHaveText('Saved')

/** The visible circle, which is what a coach's finger aims for. */
const circle = (target: Locator) =>
  target.locator('.marker-ring, .spot-circle, .drag-handle').first()

async function centre(target: Locator) {
  await target.scrollIntoViewIfNeeded()
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function drag(page: Page, from: Locator, to: Locator | { x: number; y: number }) {
  await from.scrollIntoViewIfNeeded()
  if ('boundingBox' in to) await to.scrollIntoViewIfNeeded()
  const a = await centre(from)
  const b = 'boundingBox' in to ? await centre(to) : to
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 12 })
  await page.mouse.up()
}

test('Hello world opens, with every nav screen reachable', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Hello world')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Get ready!' })).toBeVisible()
  await expect(page.locator('.versus')).toContainText('NSFC')
  for (const name of ['Game Planner', 'Roster', 'Players', 'Season Report', 'Home']) {
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page.locator('main h1')).toBeVisible()
  }
})

test('Hello styles: colors, fonts and icons', async ({ page }) => {
  await page.goto('/#/style')
  const swatches = page.locator('.swatch')
  await expect(swatches).toHaveCount(3)
  await expect(swatches.nth(0)).toHaveCSS('background-color', 'rgb(16, 23, 25)')
  await expect(swatches.nth(1)).toHaveCSS('background-color', 'rgb(23, 107, 69)')
  await expect(swatches.nth(2)).toHaveCSS('background-color', 'rgb(198, 255, 0)')
  await expect(page.locator('.icon-samples svg')).toHaveCount(5)
  await page.evaluate(() => document.fonts.ready)
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family),
  )
  expect(loaded.join()).toContain('Barlow Condensed')
  expect(loaded.join()).toContain('Inter')
})

test('no text on any screen is smaller than 16px', async ({ page }) => {
  for (const path of ['home', `planner/${WESTFIELD}`, 'roster', 'players', 'season', 'style']) {
    await page.goto(`/#/${path}`)
    await expect(page.locator('main h1')).toBeVisible()
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter(
          (el) =>
            [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) &&
            parseFloat(getComputedStyle(el).fontSize) < 16,
        )
        .map((el) => `${el.className}: ${el.textContent}`),
    )
    expect(small, path).toEqual([])
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0)
  }
})

test('drag from squad to spot, between spots and off the field', async ({ page }) => {
  await page.goto(`/#/planner/${BROOKSIDE}`)
  await expect(page.locator('.squad')).toContainText('Total minutes')
  const before = Number(await squad(page, 'sam').locator('.ring-number').innerText())

  // Squad → spot: the spot fills and both rings count the block.
  await drag(page, circle(squad(page, 'sam')), circle(spot(page, 'ST')))
  await expect(spot(page, 'ST')).toHaveAttribute('data-player', id('sam'))
  await expect(marker(page, 'sam')).toContainText('12 total minutes')
  await expect(squad(page, 'sam').locator('.ring-number')).toHaveText(String(before + 12))

  // Two players on one spot is rejected.
  await drag(page, circle(squad(page, 'avery')), circle(spot(page, 'ST')))
  await expect(page.locator('.toast')).toContainText('One player per spot')
  await expect(spot(page, 'ST')).toHaveAttribute('data-player', id('sam'))
  await expect(marker(page, 'avery')).toHaveCount(0)

  // Between spots.
  await drag(page, circle(marker(page, 'sam')), circle(spot(page, 'CM')))
  await expect(spot(page, 'CM')).toHaveAttribute('data-player', id('sam'))
  await expect(spot(page, 'ST')).not.toHaveAttribute('data-player', /.*/)

  // Open grass is not a position: the player stays put.
  const grass = (await page.locator('.play-area').boundingBox())!
  await drag(page, circle(marker(page, 'sam')), {
    x: grass.x + grass.width * 0.4,
    y: grass.y + grass.height * 0.5,
  })
  await expect(page.locator('.toast')).toContainText('isn’t a position')
  await expect(spot(page, 'CM')).toHaveAttribute('data-player', id('sam'))

  // The change survives a reload.
  await saved(page)
  await page.reload()
  await expect(spot(page, 'CM')).toHaveAttribute('data-player', id('sam'))

  // Off the field.
  await drag(page, circle(marker(page, 'sam')), page.locator('.fairness'))
  await expect(marker(page, 'sam')).toHaveCount(0)
  await expect(squad(page, 'sam').locator('.ring-number')).toHaveText(String(before))
  await saved(page)
  await page.reload()
  await expect(marker(page, 'sam')).toHaveCount(0)
})

test('field switches between 7-a-side and 11-a-side per team', async ({ page }) => {
  await page.goto(`/#/planner/${WESTFIELD}`)
  await expect(page.locator('.pitch [data-slot]')).toHaveCount(7)

  // Switching team leaves the other team's match and opens this team's planner.
  await page.getByLabel('Team', { exact: true }).selectOption('nsfc-u16')
  await expect(page.locator('.pitch [data-slot]')).toHaveCount(11)

  await page.getByLabel('Team', { exact: true }).selectOption('nsfc-u14')
  await expect(page.locator('.team-bar')).toContainText('7-a-side')
  await page.goto('/#/roster')
  await page.getByRole('button', { name: '11-a-side' }).click()
  await page.getByRole('button', { name: 'Apply team setup' }).click()
  await page.getByRole('button', { name: 'Apply changes' }).click()
  await expect(page.locator('.toast')).toContainText('Team setup saved')
  await page.goto(`/#/planner/${WESTFIELD}`)
  await page.reload()
  await expect(page.locator('.pitch [data-slot]')).toHaveCount(11)
  await expect(page.locator('.pitch [data-player]')).toHaveCount(7)
})

test('injury at minute 20 reflows the remaining blocks and survives reload', async ({ page }) => {
  await page.goto(`/#/planner/${OAKWOOD}`)
  await expect(page.getByRole('tab')).toHaveCount(4)
  await expect(page.getByRole('tab').nth(2)).toContainText('20–30')
  await page.getByRole('tab').nth(2).click()
  const injuredSlot = 'CB2'
  const hurt = id('jordan')
  await expect(spot(page, injuredSlot)).toHaveAttribute('data-player', hurt)
  await expect(squad(page, 'jordan')).toContainText('+30')

  await page.getByRole('button', { name: 'Start match' }).click()
  await page.getByRole('tab').nth(2).click()
  await page.locator(`.pitch [data-player="${hurt}"] .marker-ring`).waitFor()
  await drag(
    page,
    page.locator(`.pitch [data-player="${hurt}"] .marker-ring`),
    page.locator('[data-drop="injury"]'),
  )
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('spinbutton', { name: 'Minute' })).toHaveValue('20')
  const replacement = (await dialog.locator('.choice[aria-pressed="true"] b').innerText()).trim()
  expect(replacement).toBe('Quinn')
  await expect(dialog.locator('.preview')).toContainText('Jordan Lee30 → 10')
  await dialog.getByRole('button', { name: 'Update plan' }).click()

  const zone = page.locator('[data-drop="injury"]')
  await expect(zone).toContainText('10 total minutes')
  for (const block of [2, 3]) {
    await page.getByRole('tab').nth(block).click()
    await expect(page.locator(`.pitch [data-player="${hurt}"]`)).toHaveCount(0)
    await expect(spot(page, injuredSlot).locator('.marker-name')).toHaveText(replacement)
  }
  // Quinn played 20 before the injury and picks up both remaining blocks.
  await expect(marker(page, 'quinn')).toContainText('40 total minutes')

  await saved(page)
  await page.reload()
  await expect(zone).toContainText('10 total minutes')
  await page.getByRole('tab').nth(3).click()
  await expect(marker(page, 'quinn')).toContainText('40 total minutes')

  // Finishing the match feeds the season report and the player view.
  await page.getByRole('button', { name: 'Full time', exact: true }).click()
  await page.getByRole('button', { name: 'Finish match' }).click()
  await page.getByRole('button', { name: 'View season report' }).click()
  await expect(page.locator('.season-table thead')).toContainText('Nov 21')
  await expect(page.locator('.minutes-cell.exit')).toHaveText('10')
})

test('a red card leaves six players in the shape the coach picks', async ({ page }) => {
  await page.goto(`/#/planner/${WESTFIELD}`)
  await page.getByRole('button', { name: 'Start match' }).click()
  await circle(marker(page, 'casey')).click()
  await page.getByRole('button', { name: 'Red card' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '2–1–2' }).click()
  await dialog.getByRole('button', { name: 'Update plan' }).click()
  await expect(page.locator('.pitch [data-slot]')).toHaveCount(6)
  await expect(page.locator('.pitch [data-player]')).toHaveCount(6)
  await saved(page)
  await page.reload()
  await expect(page.locator('.pitch [data-slot]')).toHaveCount(6)
  await page.getByRole('button', { name: 'Undo last event' }).click()
  await expect(page.locator('.pitch [data-player]')).toHaveCount(7)
})

test('season report and player view show saved data with zones', async ({ page }) => {
  await page.goto('/#/season')
  await expect(page.locator('.headline')).toHaveText(
    '1,680 total minutes · 168 average per player · Gap 144 minutes',
  )
  await expect(page.locator('tbody tr').first()).toContainText('Alex Morgan')
  await expect(page.locator('tbody tr').first().locator('.total-cell')).toContainText('240')
  await page.getByRole('button', { name: 'Cameron Scott, Oct 3: 24 minutes' }).click()
  await expect(page.getByRole('dialog')).toContainText('24 total minutes')
  await page.getByRole('button', { name: 'Back to report' }).click()
  await page.locator('.player-cell', { hasText: 'Cameron Scott' }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.locator('.zone-map')).toContainText('Attack')
  await drawer.getByRole('button', { name: /Try at ST/ }).click()
  await expect(spot(page, 'ST')).toHaveAttribute('data-player', id('cameron'))

  await page.goto(`/#/players/${id('taylor')}`)
  const panel = page.locator('.player-panel')
  await expect(panel).toContainText('Taylor Reed')
  await expect(panel.getByRole('img', { name: '180 total minutes' })).toBeVisible()
  await expect(panel.locator('.zone-map')).toHaveAttribute('aria-label', /Midfield: \d+ blocks/)
})

test('check-ins and a player photo persist', async ({ page }) => {
  await page.goto('/#/roster')
  const feeling = page.getByLabel('How Alex Morgan feels')
  await feeling.selectOption('sore')
  await saved(page)
  await expect(feeling).toHaveValue('sore')

  await page.getByRole('button', { name: 'Edit Alex Morgan', exact: true }).click()
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMLaQAAAABJRU5ErkJggg==',
    'base64',
  )
  await page.locator('input[type="file"]').setInputFiles({
    name: 'face.png',
    mimeType: 'image/png',
    buffer: png,
  })
  await expect(page.getByRole('dialog').locator('img.avatar')).toBeVisible()
  await page.getByRole('button', { name: 'Save player' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.reload()
  await expect(feeling).toHaveValue('sore')
  await page.goto(`/#/planner/${WESTFIELD}`)
  await expect(marker(page, 'alex').locator('img.avatar')).toBeVisible()
})

test('portrait: squad and field fit together, and dragging up works @touch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1080 })
  await page.goto(`/#/planner/${BROOKSIDE}`)
  await expect(squad(page, 'alex')).toBeInViewport({ ratio: 0.9 })
  await expect(spot(page, 'GK')).toBeInViewport({ ratio: 0.9 })
  await drag(page, circle(squad(page, 'alex')), circle(spot(page, 'GK')))
  await expect(spot(page, 'GK')).toHaveAttribute('data-player', id('alex'))
})

test('touch: swipe drags players on and off the field @touch', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Needs Chromium to synthesise touch gestures')
  await page.goto(`/#/planner/${BROOKSIDE}`)
  const cdp = await page.context().newCDPSession(page)
  // A finger drags slightly below the marker's destination: the app lifts it into view.
  const swipe = async (from: Locator, to: Locator) => {
    await to.scrollIntoViewIfNeeded()
    const a = await centre(from)
    const b = await centre(to)
    const at = (x: number, y: number) => [{ x, y }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(a.x, a.y) })
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: at(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y + 34 - a.y) * i) / 12),
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }

  await swipe(circle(squad(page, 'alex')), circle(spot(page, 'GK')))
  await expect(spot(page, 'GK')).toHaveAttribute('data-player', id('alex'))
  // Sideways drag that starts on the row itself, not the ring handle.
  await swipe(squad(page, 'jamie').locator('.player-name'), circle(spot(page, 'ST')))
  await expect(spot(page, 'ST')).toHaveAttribute('data-player', id('jamie'))
  await swipe(circle(marker(page, 'jamie')), circle(spot(page, 'CM')))
  await expect(spot(page, 'CM')).toHaveAttribute('data-player', id('jamie'))
  await swipe(circle(marker(page, 'jamie')), page.locator('.squad h2'))
  await expect(marker(page, 'jamie')).toHaveCount(0)
})
