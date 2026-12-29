/**
 * Drives the real built app in throwaway folders. Run "npm run build" first.
 * Usage: npm run test:app [-- folder-for-screenshots]
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createServer } from 'node:http'
import { _electron, chromium } from '@playwright/test'

const shots = process.argv[2]
/** Copies still open, so a failed check never leaves one behind. */
const running = new Map()
const kill = (pid) => execFileSync('taskkill', ['/T', '/F', '/PID', String(pid)])

async function open(dir) {
  const app = await _electron.launch({
    // Set MYCRANN_EXE to test a finished .exe in place of the built files.
    executablePath: process.env.MYCRANN_EXE,
    // Its own profile, so it never clashes with a copy the user has open.
    args: [...(process.env.MYCRANN_EXE ? [] : ['.']), `--user-data-dir=${join(dir, 'profile')}`],
    env: { ...process.env, MYCRANN_DATA_DIR: join(dir, 'data') },
    // Otherwise Playwright forces light mode.
    colorScheme: null,
    timeout: 20_000
  })
  // The real process: app.process() is only a launcher here.
  const pid = await app.evaluate(() => process.pid)
  running.set(dir, pid)
  app.once('close', () => running.delete(dir))
  const page = await app.firstWindow()
  page.setDefaultTimeout(8_000)
  const problems = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.getByRole('navigation').getByText('My Family Tree').waitFor()
  return { app, page, problems }
}

const dialog = (page) => page.getByRole('dialog')
const card = (page, name) => page.getByRole('region', { name })
const saved = (page) => page.getByText('All changes saved').waitFor()

/** Fills in the open form and saves it. */
async function submit(page, fields, button = 'Add new person') {
  for (const [label, value] of Object.entries(fields)) {
    const box = dialog(page).getByLabel(label, { exact: true })
    if ((await box.evaluate((e) => e.tagName)) === 'SELECT') await box.selectOption({ label: value })
    else await box.fill(value)
  }
  await dialog(page).getByRole('button', { name: button, exact: true }).click()
  await dialog(page).waitFor({ state: 'detached' })
}

async function addFirst(page, fields) {
  await page.getByRole('button', { name: 'Add the first person' }).click()
  await submit(page, fields)
}

async function names(page) {
  await page.getByRole('button', { name: 'People', exact: true }).click()
  return (await page.getByRole('main').locator('li .font-medium').allTextContents()).sort()
}

const shot = async (page, name) => {
  if (!shots) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shots, name) })
}

/** Saves a ready-made family straight to the database, then reloads the window. */
async function seed(page, people, unions, homePersonId) {
  const put = (table, data) => ({ table, id: data.id, kind: 'put', data })
  const event = (type, date) => ({ id: `${type}-${date}`, type, label: '', date, place: '', notes: '' })
  const changes = [
    put('info', { id: 'tree', name: 'My Family Tree', homePersonId }),
    ...people.map(([id, gender, born, died]) => {
      const [firstName, lastName] = id.split(' ')
      return put('persons', {
        id, firstName, middleName: '', lastName, suffix: '', nicknames: [], alternateNames: [], gender, living: 'auto',
        events: [born && event('birth', born), died && event('death', died)].filter(Boolean),
        citations: [], biography: '', mediaIds: [], profileMediaId: null
      })
    }),
    ...unions.map(([partnerIds, status, marriageDate, children, relation = 'biological'], i) =>
      put('unions', {
        id: `u${i}`, partnerIds, status, marriageDate, marriagePlace: '', endDate: '', notes: '',
        children: children.map((personId) => ({ personId, relation }))
      })
    )
  ]
  await page.evaluate((c) => window.desktop.save(c), changes)
  await page.reload()
  await page.getByRole('navigation').getByText('My Family Tree').waitFor()
}

const treeCard = (page, name) => page.getByRole('main').getByRole('button', { name: new RegExp(`^${name},`) })

/** Waits until this person is in focus and in the middle of the canvas. */
const centred = (page, name) =>
  page.waitForFunction((name) => {
    const card = document.querySelector('.card[aria-current]')
    if (!card?.ariaLabel.startsWith(`${name},`)) return false
    const a = card.querySelector('rect').getBoundingClientRect()
    const b = card.ownerSVGElement.getBoundingClientRect()
    return Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) < 3
  }, name)

const checks = {
  async 'interactive tree and right-click menu'(dir) {
    let { app, page, problems } = await open(dir)
    await seed(
      page,
      [
        ['Thomas Example', 'male', '1861', '1936'], ['Mary First', 'female', '1862', '1930'], ['Anne Second', 'female', '1870', '1940'],
        ['Rose Third', 'female', '1880', '1950'], ['James Example', 'male', '1830', '1900'], ['Eliza Gran', 'female', '1835', '1905'],
        ['Peter Example', 'male', '1800', '1870'], ['Honor Old', 'female', '1802', '1880'], ['John Example', 'male', '1887', '1960'],
        ['Kate Example', 'female', '1889', '1970'], ['Pat Example', 'male', '1897', '1980'], ['Nora Example', 'female', '1906', '1990'],
        ['Una Example', 'female', '1908', '1991'], ['Bill Other', 'male', '1885', '1950'], ['Tess Other', 'female', '1912', '1999']
      ],
      [
        [['Thomas Example', 'Mary First'], 'divorced', '1885', ['John Example', 'Kate Example']],
        [['Thomas Example', 'Anne Second'], 'separated', '1895', ['Pat Example'], 'adopted'],
        [['Thomas Example', 'Rose Third'], 'married', '1905', ['Nora Example', 'Una Example']],
        [['Eliza Gran', 'James Example'], 'married', '1858', ['Thomas Example']],
        [['Peter Example', 'Honor Old'], 'partners', '', ['James Example']],
        [['Kate Example', 'Bill Other'], 'married', '1910', ['Tess Other']]
      ],
      'Thomas Example'
    )
    await page.getByRole('button', { name: 'Interactive Tree' }).click()
    await treeCard(page, 'Tess Other').waitFor()
    assert.equal(await page.locator('.card').count(), 15)
    await page.getByRole('button', { name: 'Fit to screen' }).click()
    await shot(page, 'phase3-light.png')
    const outside = await page.evaluate(() => {
      const box = document.querySelector('.card').ownerSVGElement.getBoundingClientRect()
      return [...document.querySelectorAll('.card')].filter((c) => {
        const r = c.getBoundingClientRect()
        return r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom
      }).length
    })
    assert.equal(outside, 0)

    // The right-click menu refocuses the tree on that person.
    await treeCard(page, 'Kate Example').click({ button: 'right' })
    await shot(page, 'phase3-menu.png')
    await page.getByRole('menuitem', { name: 'Focus on Person' }).click()
    await centred(page, 'Kate Example')
    await page.getByRole('menu').waitFor({ state: 'detached' })
    await treeCard(page, 'Thomas Example').dblclick()
    await centred(page, 'Thomas Example')

    // Right-clicking a second person swaps the menu, and Escape closes it.
    await treeCard(page, 'Thomas Example').click({ button: 'right' })
    await treeCard(page, 'James Example').click({ button: 'right' })
    await page.getByRole('menu', { name: 'James Example' }).waitFor()
    assert.equal(await page.getByRole('menu').count(), 1)
    await page.keyboard.press('Escape')
    await page.getByRole('menu').waitFor({ state: 'detached' })

    // Adding from the menu redraws the tree, and undo takes it back.
    await treeCard(page, 'James Example').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Add Child' }).click()
    await submit(page, { 'First name': 'Extra' })
    await treeCard(page, 'Thomas Example').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Add Child' }).click()
    await submit(page, { 'First name': 'Newborn', 'Other parent': 'Rose Third' })
    await treeCard(page, 'Newborn Example').waitFor()
    await page.keyboard.press('Control+z')
    await treeCard(page, 'Newborn Example').waitFor({ state: 'detached' })

    // Dragging and the wheel move the canvas without opening anything.
    const percent = () => page.getByText(/^\d+%$/).innerText()
    const before = await treeCard(page, 'Thomas Example').boundingBox()
    await page.mouse.move(before.x + 100, before.y + 20)
    await page.mouse.down()
    await page.mouse.move(before.x + 160, before.y + 60, { steps: 5 })
    await page.mouse.up()
    const after = await treeCard(page, 'Thomas Example').boundingBox()
    assert(Math.abs(after.x - before.x - 60) < 2 && Math.abs(after.y - before.y - 40) < 2)
    const zoomBefore = await percent()
    await page.mouse.wheel(0, -300)
    await page.waitForFunction((old) => !document.body.innerText.includes(old), zoomBefore)

    await treeCard(page, 'Thomas Example').click({ button: 'right' })
    assert(await page.getByRole('menuitem', { name: 'Set as Home Person' }).isDisabled())
    await page.keyboard.press('Escape')

    // Searching keeps the tree open, from the new person's point of view.
    await page.keyboard.press('Control+f')
    await page.keyboard.type('john')
    await page.keyboard.press('Enter')
    await centred(page, 'John Example')
    await page.getByLabel('Ancestors').selectOption('1')
    await treeCard(page, 'James Example').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Switch light or dark' }).click()
    await shot(page, 'phase3-dark.png')
    await app.close()
    ;({ app, page } = await open(dir))
    // A tree this small opens showing everyone.
    await page.locator('.card[aria-current][aria-label^="John Example"]').waitFor()
    await app.close()
    assert.deepEqual(problems, [])
  },

  async 'pedigree, descendant, fan and family charts'(dir) {
    let { app, page, problems } = await open(dir)
    // Six generations of ancestors with one gap, numbered so that parents are 2n and 2n + 1.
    const people = []
    const unions = []
    for (let n = 1; n < 64; n++) {
      if (n === 13 || n === 26 || n === 27 || n >= 52 && n < 56) continue
      const born = 1950 - Math.floor(Math.log2(n)) * 30
      people.push([`Person${n} Example`, n % 2 ? 'female' : 'male', String(born), n > 3 ? String(born + 70) : null])
      if (n > 1 && n % 2 === 0) {
        const pair = [n, n + 1].filter((p) => p !== 13).map((p) => `Person${p} Example`)
        unions.push([pair, n === 2 ? 'divorced' : 'married', '', [`Person${n / 2} Example`]])
      }
    }
    for (const name of ['Stepmum', 'Halfbrother', 'Husband', 'Daughter', 'Son', 'Grandson']) people.push([`${name} Example`, 'unknown', '1975'])
    unions.push([['Person2 Example', 'Stepmum Example'], 'married', '1970', ['Halfbrother Example']])
    unions.push([['Person1 Example', 'Husband Example'], 'separated', '1974', ['Daughter Example', 'Son Example']])
    unions.push([['Son Example'], 'unknown', '', ['Grandson Example']])
    await seed(page, people, unions, 'Person1 Example')

    await page.locator('nav button', { hasText: 'Charts' }).click()
    const tab = (name) => page.getByRole('group', { name: 'Chart type' }).getByRole('button', { name }).click()
    await treeCard(page, 'Person1 Example').waitFor()
    await page.getByLabel('Generations').selectOption('All')
    await page.getByRole('button', { name: 'Fit to screen' }).click()
    await treeCard(page, 'Person63 Example').waitFor()
    assert.equal(await page.locator('.card').count(), 56)
    await page.getByLabel('Generations').selectOption('3')
    await page.getByRole('button', { name: 'Fit to screen' }).click()
    await treeCard(page, 'Person63 Example').waitFor({ state: 'detached' })
    await shot(page, 'phase4-pedigree.png')

    await tab('Descendants')
    await treeCard(page, 'Grandson Example').waitFor()
    assert.equal(await page.locator('.card').count(), 5)
    await page.getByLabel('Runs').selectOption('Across')
    await shot(page, 'phase4-descendants.png')

    await tab('Fan')
    await treeCard(page, 'Person32 Example').waitFor()
    await shot(page, 'phase4-fan.png')
    await page.getByLabel('Shape').selectOption('Full circle')
    await page.getByLabel('Generations').selectOption('6')
    await page.getByRole('button', { name: 'Fit to screen' }).click()
    await shot(page, 'phase4-fan-full.png')
    await treeCard(page, 'Person6 Example').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Focus on Person' }).click()
    await page.getByRole('heading', { name: 'Person6 Example' }).waitFor()
    await page.locator('[aria-current=true][aria-label^="Person6 Example"]').waitFor()
    await treeCard(page, 'Person1 Example').waitFor({ state: 'detached' })
    await page.keyboard.press('Control+f')
    await page.keyboard.type('person1 example')
    await page.keyboard.press('Enter')

    await tab('Family Overview')
    for (const name of ['Halfbrother', 'Stepmum', 'Person3', 'Daughter', 'Husband']) await treeCard(page, `${name} Example`).waitFor()
    assert.equal(await treeCard(page, 'Grandson Example').count(), 0)
    await page.getByRole('button', { name: 'Fit to screen' }).click()
    await shot(page, 'phase4-family.png')
    await app.close()
    ;({ app, page } = await open(dir))
    await treeCard(page, 'Halfbrother Example').waitFor()
    await app.close()
    assert.deepEqual(problems, [])
  },

  async 'relationships, duplicates, timeline and gallery'(dir) {
    let { app, page, problems } = await open(dir)
    await seed(
      page,
      [
        ['Peter Example', 'male', '1800', '1870'], ['Honor Example', 'female', '1802', '1880'],
        ['Michael Example', 'male', '1830', '1900'], ['Martin Example', 'male', '1832', '1899'],
        ['Brigid Stone', 'female', '1835'], ['Bride Stone', 'unknown', '1835', '1910'],
        ['Kate Example', 'female', '1860', '1930'], ['Tom Example', 'male', '1863', '1940'],
        ['Nora Example', 'female', '1862', '1935'], ['Lone Stranger', 'male', '1900']
      ],
      [
        [['Peter Example', 'Honor Example'], 'married', '1828', ['Michael Example', 'Martin Example']],
        [['Michael Example', 'Brigid Stone'], 'married', '1850', ['Kate Example']],
        [['Michael Example', 'Bride Stone'], 'unknown', '', ['Tom Example']],
        [['Martin Example'], 'unknown', '', ['Nora Example']]
      ],
      'Kate Example'
    )
    const go = (name) => page.locator('nav button', { hasText: name }).click()
    const result = card(page, 'Result')
    const choose = async (box, text) => {
      await page.getByRole('combobox', { name: box }).fill(text)
      await page.getByRole('option').first().click()
    }

    // From the right-click menu, then by choosing people.
    await go('Interactive Tree')
    await treeCard(page, 'Honor Example').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Calculate Relationship' }).click()
    await result.getByText('great-grandmother').waitFor({ state: 'detached' })
    assert.match(await result.innerText(), /Honor Example is Kate Example’s grandmother/)
    await choose('Second person', 'nora')
    await result.getByText('1st cousin').first().waitFor()
    assert.equal(await page.locator('.card').count(), 6)
    await shot(page, 'phase5-relationship.png')
    await choose('Second person', 'tom')
    assert.match(await result.innerText(), /half-brother/)
    await choose('Second person', 'lone')
    await result.getByText('No link found').waitFor()

    // The same wife entered twice.
    await go('Duplicates')
    await page.getByRole('button', { name: /Brigid Stone.*Bride Stone|Bride Stone.*Brigid Stone/ }).click()
    const compare = card(page, 'Compare')
    await compare.waitFor()
    await shot(page, 'phase5-duplicates.png')
    await compare.getByRole('button', { name: 'Merge into one person' }).click()
    await page.getByText('No likely duplicates found.').waitFor()
    await go('Relationships')
    await choose('Second person', 'tom')
    assert.match(await result.innerText(), /Tom Example is Kate Example’s brother/)
    await page.keyboard.press('Control+z')
    await result.getByText('half-brother').waitFor()
    await go('Duplicates')
    await page.getByRole('button', { name: /Brigid Stone/ }).first().click()
    await compare.getByRole('button', { name: 'These are different people' }).click()
    await page.getByText('No likely duplicates found.').waitFor()

    await go('Timeline')
    await page.getByText('Death of father Michael Example').waitFor()
    // The mouse is still over the menu item, which must keep its selected colour.
    await page.waitForTimeout(300)
    const colour = (name) => page.locator('nav button', { hasText: name }).evaluate((e) => getComputedStyle(e).backgroundColor)
    const selected = await colour('Timeline')
    await page.mouse.move(700, 600)
    await page.waitForTimeout(300)
    assert.equal(await colour('Timeline'), selected)
    await shot(page, 'phase5-timeline.png')
    await page.getByLabel('Show').selectOption('Whole tree')
    await page.getByLabel('Events').selectOption('Marriages')
    await page.getByText('Marriage of Peter Example and Honor Example').waitFor()
    assert.equal(await page.getByRole('main').locator('ol li').count(), 2)

    await go('Media Gallery')
    const photo = join(dir, 'Family.png')
    await page.screenshot({ path: photo })
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, photo)
    await page.getByRole('button', { name: 'Add files' }).click()
    await page.getByRole('button', { name: /Family.*Not linked to anyone/ }).click()
    await dialog(page).getByRole('combobox', { name: 'Link someone' }).fill('kate')
    await dialog(page).getByRole('option').first().click()
    await dialog(page).getByRole('button', { name: 'Use as profile photo' }).click()
    await submit(page, { Title: 'Portrait of Kate' }, 'Save')
    await page.getByRole('button', { name: /Portrait of Kate.*Kate Example/ }).waitFor()
    await shot(page, 'phase5-gallery.png')
    await saved(page)
    await app.close()

    ;({ app, page } = await open(dir))
    await page.getByRole('button', { name: /Portrait of Kate/ }).click()
    await dialog(page).getByRole('button', { name: 'Delete' }).click()
    await page.getByText('No photos or documents yet').waitFor()
    await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
    await page.getByRole('button', { name: /Portrait of Kate/ }).waitFor()
    await go('Duplicates')
    await page.getByText('No likely duplicates found.').waitFor()
    await app.close()
    assert.deepEqual(problems, [])
  },

  async 'backup, restore and GEDCOM'(dir) {
    const backup = join(dir, 'backup.json')
    const gedcom = join(dir, 'tree.ged')
    /** Answers the next open and save windows with these files. */
    const answer = (app, file) =>
      app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
      }, file)
    const settings = (page) => page.locator('nav button', { hasText: 'Settings' }).click()
    const press = (page, name) => page.getByRole('button', { name, exact: true }).click()

    let { app, page, problems } = await open(dir)
    await seed(
      page,
      [['Dan Example', 'male', '1861', '1936'], ['Una Example', 'female', '1862', '1930'], ['Kit Example', 'male', '1999']],
      [[['Dan Example', 'Una Example'], 'married', '1885', ['Kit Example']]],
      'Dan Example'
    )
    const photo = join(dir, 'Portrait.png')
    await page.screenshot({ path: photo })
    await answer(app, photo)
    await page.locator('nav button', { hasText: 'Person Profile' }).click()
    await press(page, 'Add a photo')
    await page.getByRole('button', { name: 'Portrait' }).waitFor()

    await settings(page)
    await answer(app, backup)
    await press(page, 'Save a full backup')
    await page.getByText(`Saved to ${backup}`).waitFor()
    await answer(app, gedcom)
    await press(page, 'Export GEDCOM')
    await shot(page, 'phase6-export.png')
    await press(page, 'Choose where to save')
    await page.getByText(`Saved to ${gedcom}`).waitFor()
    assert.doesNotMatch(readFileSync(gedcom, 'utf8'), /1999/)
    assert.equal(readdirSync(join(dir, 'tree media')).length, 1)

    // Added beside what is there, then undone.
    await press(page, 'Restore or import a file')
    await dialog(page).getByText('Import a GEDCOM file').waitFor()
    await press(page, 'Add to my tree')
    await page.getByText('3 people brought in').waitFor()
    assert.equal((await names(page)).length, 6)
    await page.keyboard.press('Control+z')
    assert.equal((await names(page)).length, 3)

    // Going back to the backup brings back someone deleted since.
    await page.getByRole('main').getByText('Kit Example').click()
    await page.getByRole('button', { name: 'Delete Kit Example' }).click()
    await settings(page)
    await answer(app, backup)
    await press(page, 'Restore or import a file')
    await dialog(page).getByText('Restore a backup').waitFor()
    await shot(page, 'phase6-restore.png')
    await press(page, 'Restore and replace')
    await treeCard(page, 'Kit Example').waitFor()
    await saved(page)
    await settings(page)
    await page.waitForTimeout(300)
    await shot(page, 'phase6-settings.png')
    await app.close()
    assert.deepEqual(problems, [])

    // A new computer: the damaged file is refused, then the good one restored with its photo.
    const fresh = join(dir, 'fresh')
    ;({ app, page, problems } = await open(fresh))
    try {
      const bad = join(dir, 'bad.json')
      writeFileSync(bad, readFileSync(backup, 'utf8').slice(0, -40))
      await answer(app, bad)
      await press(page, 'Open a GEDCOM file or backup')
      await page.getByRole('alert').getByText('This backup is damaged').waitFor()
      await answer(app, backup)
      await press(page, 'Open a GEDCOM file or backup')
      await dialog(page).getByRole('button', { name: 'Restore', exact: true }).click()
      await treeCard(page, 'Dan Example').waitFor()
      await page.locator('nav button', { hasText: 'Media Gallery' }).click()
      await page.waitForFunction(() => document.images.length === 1 && document.images[0].naturalWidth > 0)
      await saved(page)
      await app.close()

      // An automatic backup from the end of that session.
      ;({ app, page } = await open(fresh))
      assert.equal((await names(page)).length, 3)
      await settings(page)
      await press(page, 'Look at this one')
      await dialog(page).getByText('Restore a backup').waitFor()
      await page.keyboard.press('Escape')
      await dialog(page).waitFor({ state: 'detached' })
      await app.close()
    } finally {
      if (running.has(fresh)) kill(running.get(fresh))
    }
    assert.deepEqual(problems, [])
  },

  async 'printing, pictures, PDF and reports'(dir) {
    const { app, page, problems } = await open(dir)
    await seed(
      page,
      [
        ['Dan Example', 'male', '1861', '1936'], ['Una Example', 'female', '1862', '1930'], ['Kit Example', 'male', '1999'],
        ['Old Example', 'male', '1830', '1900'], ['Ann Example', 'female', '1832', '1901'], ['Sis Example', 'female', '1890', '1970']
      ],
      [[['Dan Example', 'Una Example'], 'divorced', '1885', ['Kit Example', 'Sis Example']], [['Old Example', 'Ann Example'], 'married', '1858', ['Dan Example']]],
      'Dan Example'
    )
    // A photo, to be sure pictures make it into the files.
    const photo = join(dir, 'Portrait.png')
    await page.screenshot({ path: photo })
    const answer = (path) =>
      app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
      }, path)
    const go = (name) => page.locator('nav button', { hasText: name }).click()
    const pick = (label, option) => dialog(page).getByLabel(label, { exact: true }).selectOption({ label: option })
    await answer(photo)
    await go('Person Profile')
    await page.getByRole('button', { name: 'Add a photo' }).click()
    await page.getByRole('button', { name: 'Portrait' }).waitFor()

    const save = async (file, button) => {
      const path = join(dir, file)
      await answer(path)
      await dialog(page).getByRole('button', { name: button, exact: true }).click()
      await page.getByText(`Saved to ${path}`).waitFor()
      await dialog(page).waitFor({ state: 'detached' })
      return readFileSync(path)
    }
    const openExport = async () => {
      await page.getByRole('main').getByRole('button', { name: 'Export', exact: true }).click()
      await dialog(page).getByRole('img', { name: /Preview/ }).waitFor()
    }
    const pdf = (bytes) => {
      const text = bytes.toString('latin1')
      assert(text.startsWith('%PDF'))
      const boxes = [...text.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [Number(m[1]), Number(m[2])])
      return { pages: [...text.matchAll(/\/Type\s*\/Page\b(?!s)/g)].length, mm: boxes.map((b) => b.map((n) => Math.round((n * 25.4) / 72))) }
    }

    await go('Interactive Tree')
    await openExport()
    assert.equal(await dialog(page).getByLabel('Title', { exact: true }).inputValue(), 'Family tree of Dan Example')
    await dialog(page).getByLabel('Subtitle').fill('Fish & <chips>')
    await dialog(page).getByLabel('Number the generations').check()
    await shot(page, 'phase7-page.png')
    const one = pdf(await save('one.pdf', 'Save PDF'))
    assert.equal(one.pages, 1)
    assert.deepEqual(one.mm[0], [297, 210])

    await openExport()
    await pick('Save as', 'PDF or print: several pages to join')
    await dialog(page).getByLabel('Pages wide').fill('3')
    const pages = await page.locator('[data-page]').count()
    assert(pages >= 3)
    await shot(page, 'phase7-tiled.png')
    assert.equal(pdf(await save('tiled.pdf', 'Save PDF')).pages, pages)

    await openExport()
    await pick('Save as', 'SVG drawing')
    const svg = (await save('chart.svg', 'Save SVG')).toString()
    assert.match(svg, /Dan[\s\S]*Kit/)
    assert.match(svg, /data:image\/jpeg/)
    assert.doesNotMatch(svg, /1999|media:|class=|var\(/)
    // Opened by itself, as another program would.
    const valid = await page.evaluate((text) => new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('parsererror') === null, svg)
    assert(valid)

    await openExport()
    await pick('Save as', 'PNG picture')
    await pick('Size', 'On paper, 300 DPI')
    const png = await save('chart.png', 'Save PNG')
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [3508, 2480])
    if (shots) writeFileSync(join(shots, 'phase7-chart.png'), png)

    await openExport()
    await pick('Save as', 'JPEG picture')
    await pick('Colours', 'Same as on screen')
    await pick('Size', 'Double size (2x)')
    assert.equal((await save('chart.jpg', 'Save JPEG')).readUInt16BE(0), 0xffd8)

    // Every other chart, and the print button. The real print window would wait for a person.
    await app.evaluate(({ app }) => {
      globalThis.printed = []
      app.on('web-contents-created', (_event, contents) => {
        contents.print = (options, done) => {
          globalThis.printed.push(options)
          done(false, 'Print job canceled')
        }
      })
    })
    await go('Charts')
    for (const name of ['Pedigree', 'Descendants', 'Fan', 'Family Overview']) {
      await page.getByRole('group', { name: 'Chart type' }).getByRole('button', { name }).click()
      await openExport()
      await pick('Save as', 'PDF or print: one page')
      await pick('Paper', 'A3')
      await dialog(page).getByRole('img', { name: /Preview/ }).waitFor()
      if (name === 'Fan') await shot(page, 'phase7-fan.png')
      await dialog(page).getByRole('button', { name: 'Print', exact: true }).click()
      await dialog(page).getByText('Opening the print window').waitFor({ state: 'detached' })
      await page.keyboard.press('Escape')
      await dialog(page).waitFor({ state: 'detached' })
    }
    const printed = await app.evaluate(() => globalThis.printed)
    assert.equal(printed.length, 4)
    assert(printed.every((o) => o.pageSize === 'A3' && o.silent === false))

    await go('Reports')
    const paper = page.getByRole('article')
    await paper.getByText('Family with Una Example').waitFor()
    assert.doesNotMatch(await paper.innerText(), /1999/)
    await shot(page, 'phase7-report.png')
    for (const name of ['Ancestors', 'Descendants', 'List of everyone', 'Missing details', 'Sources']) {
      await page.getByRole('list', { name: 'Reports' }).getByRole('button', { name: new RegExp(`^${name}`) }).click()
      await paper.getByRole('heading', { name, level: 1 }).waitFor()
    }
    const path = join(dir, 'report.pdf')
    await answer(path)
    await page.getByRole('button', { name: 'Save PDF' }).click()
    await page.getByText(`Saved to ${path}`).waitFor()
    assert.deepEqual(pdf(readFileSync(path)).mm[0], [210, 297])
    if (shots) for (const file of ['one.pdf', 'tiled.pdf', 'report.pdf']) writeFileSync(join(shots, `phase7-${file}`), readFileSync(join(dir, file)))
    await app.close()
    assert.deepEqual(problems, [])
  },

  async 'sharing a tree'(dir) {
    const { app, page, problems } = await open(dir)
    await seed(
      page,
      [
        ['Dan Example', 'male', '1861', '1936'], ['Una Example', 'female', '1862', '1930'], ['Kit Example', 'male', '1890', '1960'],
        ['Old Example', 'male', '1830', '1900'], ['Ann Example', 'female', '1832', '1901'], ['Zoe Example', 'female', '1999']
      ],
      [
        [['Dan Example', 'Una Example'], 'divorced', '1885', ['Kit Example']],
        [['Old Example', 'Ann Example'], 'married', '1858', ['Dan Example']],
        [['Kit Example'], 'unknown', '', ['Zoe Example']]
      ],
      'Dan Example'
    )
    const photo = join(dir, 'Portrait.png')
    await page.screenshot({ path: photo })
    await app.evaluate(({ dialog, shell }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
      // So that nothing opens on the real screen.
      globalThis.opened = []
      shell.openPath = async (p) => (globalThis.opened.push(p), '')
      shell.showItemInFolder = (p) => void globalThis.opened.push(p)
      shell.openExternal = async (u) => void globalThis.opened.push(u)
    }, photo)
    const go = (name) => page.locator('nav button', { hasText: name }).click()
    await go('Person Profile')
    await page.getByRole('button', { name: 'Add a photo' }).click()
    await page.getByRole('button', { name: 'Portrait' }).waitFor()

    await go('Share Tree')
    await page.getByText('1 of 6 people count as living').waitFor()
    await page.getByRole('button', { name: 'Make the shared copy' }).click()
    await page.getByText('Shared copy made').waitFor()
    await page.getByRole('button', { name: 'See what they will see' }).click()
    await page.getByRole('button', { name: 'Show the folder' }).click()
    await page.getByLabel('Website address').fill('roe.netlify.app')
    const link = await page.locator('[data-link]').innerText()
    const token = /^https:\/\/roe\.netlify\.app\/([0-9a-f]{32})\/$/.exec(link)[1]
    const site = join(dir, 'data', 'Shared website')
    assert.deepEqual(await app.evaluate(() => globalThis.opened), [join(site, token, 'index.html'), site])
    await shot(page, 'phase8-share.png')
    const file = join(site, token, 'index.html')
    const openCopy = readFileSync(file)
    const packed = JSON.parse(/<script id="tree"[^>]*>(.*?)<\/script>/s.exec(openCopy.toString())[1])
    const contents = gunzipSync(Buffer.from(packed.data, 'base64')).toString()
    assert.match(contents, /Zoe/)
    assert.doesNotMatch(contents, /1999|media:|Portrait\.png/)

    // The same again with a password. The link must not change.
    await page.getByLabel('Lock it with a password').check()
    const update = page.getByRole('button', { name: 'Update the shared copy' })
    assert(await update.isDisabled())
    await page.getByLabel('Password', { exact: true }).fill('green boat lamp')
    await update.click()
    await page.getByText('Shared copy updated').waitFor()
    assert.equal(await page.locator('[data-link]').innerText(), link)
    const lockedCopy = readFileSync(file)
    await page.getByRole('button', { name: 'Make a new link' }).click()
    await page.waitForFunction((old) => document.querySelector('[data-link]').textContent !== old, link)
    assert.equal(readdirSync(site).length, 3)
    await page.getByRole('button', { name: 'Delete the copy on this computer' }).click()
    await page.getByText('is deleted').waitFor()
    assert(!readdirSync(join(dir, 'data')).includes('Shared website'))
    await app.close()
    assert.deepEqual(problems, [])

    // Now as a visitor, in an ordinary browser, from a web server.
    const server = createServer((request, response) => {
      const body = { '/open/': openCopy, '/locked/': lockedCopy }[request.url]
      response.writeHead(body ? 200 : 404, { 'content-type': 'text/html' }).end(body)
    })
    await new Promise((done) => server.listen(0, '127.0.0.1', done))
    const base = `http://localhost:${server.address().port}`
    const browser = await chromium.launch({ channel: 'msedge' })
    try {
      const visit = async (path, options) => {
        const visitor = await (await browser.newContext(options)).newPage()
        visitor.setDefaultTimeout(8_000)
        const faults = []
        const outside = []
        visitor.on('pageerror', (e) => faults.push(String(e)))
        visitor.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && faults.push(m.text()))
        visitor.on('request', (r) => !/^(data:|http:\/\/localhost)/.test(r.url()) && outside.push(r.url()))
        await visitor.goto(base + path)
        return { visitor, check: () => assert.deepEqual([faults, outside], [[], []]) }
      }
      const a = await visit('/open/', { viewport: { width: 1280, height: 800 } })
      await shot(a.visitor, 'phase8-welcome.png')
      await a.visitor.getByLabel('Your name').fill('Zoe')
      await a.visitor.getByRole('option', { name: /Zoe Example/ }).click()
      // The whole tree fits, so it is shown whole, not centred on them.
      const inFocus = (who, name) => who.locator(`.card[aria-current][aria-label^="${name}"]`).waitFor()
      await inFocus(a.visitor, 'Zoe Example')
      // Styles must have come with the page.
      assert.notEqual(await a.visitor.locator('.card rect').first().evaluate((r) => getComputedStyle(r).fill), 'rgb(0, 0, 0)')
      await treeCard(a.visitor, 'Dan Example').click()
      const panel = a.visitor.getByRole('complementary')
      await panel.getByText('Your grandfather').waitFor()
      const width = await panel.getByRole('button', { name: 'Portrait' }).locator('img').evaluate((i) => i.naturalWidth)
      assert(width > 0 && width <= 1100)
      await shot(a.visitor, 'phase8-visitor.png')
      await panel.getByRole('button', { name: /Zoe/ }).or(panel.getByRole('button', { name: /Kit/ })).first().click()
      await panel.getByText('Your father').waitFor()
      await panel.getByRole('button', { name: 'Zoe Example' }).click()
      await panel.getByText('This is you').waitFor()
      await panel.getByText('Details of living people are private').waitFor()
      await panel.getByRole('button', { name: 'Close' }).click()
      // Nothing that could change the tree.
      await treeCard(a.visitor, 'Dan Example').click({ button: 'right' })
      assert.equal(await a.visitor.getByRole('menuitem').count(), 0)
      assert.equal(await a.visitor.getByRole('button', { name: /Add|Edit|Delete|Export|Undo/ }).count(), 0)
      await panel.getByRole('button', { name: 'Close' }).click()
      await a.visitor.getByRole('button', { name: 'Charts' }).click()
      for (const name of ['Descendants', 'Fan', 'Family Overview', 'Pedigree']) {
        await a.visitor.getByRole('group', { name: 'Chart type' }).getByRole('button', { name }).click()
        await a.visitor.getByRole('group', { name: new RegExp(`^${name.slice(0, 3)}.* of Zoe`) }).waitFor()
      }
      a.check()

      const b = await visit('/locked/', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'dark' })
      assert.equal(await b.visitor.title(), 'Family tree')
      assert.doesNotMatch(await b.visitor.locator('body').innerText(), /My Family Tree|Example/)
      const locked = JSON.parse(/<script id="tree"[^>]*>(.*?)<\/script>/s.exec(lockedCopy.toString())[1])
      assert(locked.lock)
      assert.throws(() => gunzipSync(Buffer.from(locked.data, 'base64')))
      await b.visitor.getByLabel('Password').fill('not this one')
      await b.visitor.getByRole('button', { name: 'Open' }).click()
      await b.visitor.getByText('That password is not right').waitFor()
      await b.visitor.getByLabel('Password').fill('green boat lamp')
      await b.visitor.getByRole('button', { name: 'Open' }).click()
      await b.visitor.getByRole('button', { name: 'Just look around' }).tap()
      await inFocus(b.visitor, 'Dan Example')
      await shot(b.visitor, 'phase8-phone.png')
      // Two fingers moving apart.
      const zoomOf = async () => parseInt(await b.visitor.getByText(/^\d+%$/).innerText())
      const before = await zoomOf()
      const cdp = await b.visitor.context().newCDPSession(b.visitor)
      const touch = (type, gap) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: gap ? [{ x: 190 - gap, y: 500, id: 0 }, { x: 190 + gap, y: 500, id: 1 }] : [] })
      await touch('touchStart', 30)
      for (const gap of [35, 40, 45, 50, 55, 60]) await touch('touchMove', gap)
      await touch('touchEnd')
      const after = await zoomOf()
      assert(after > before * 1.6 && after < before * 2.4, `pinch went from ${before} to ${after}`)
      await treeCard(b.visitor, 'Dan Example').tap()
      await b.visitor.getByRole('complementary').getByText('1861').first().waitFor()
      await shot(b.visitor, 'phase8-phone-person.png')
      b.check()
    } finally {
      await browser.close()
      server.close()
    }
  },

  async 'a tree of 3,000 people'(dir) {
    const { app, page, problems } = await open(dir)
    const people = [['P0 Big', 'male', '1700', '1770']]
    const unions = []
    for (let i = 0; people.length < 3000; i++) {
      const wife = `W${i} Big`
      const children = Array.from({ length: 3 }, (_, c) => `P${i * 3 + c + 1} Big`)
      people.push([wife, 'female', '1700', '1770'], ...children.map((c) => [c, 'male', '1700', '1770']))
      unions.push([[`P${i} Big`, wife], 'married', '', children])
    }
    await seed(page, people, unions, 'P0 Big')
    // Found by text, as looking up roles is slow beside a list of 3,000 names.
    await page.locator('nav button', { hasText: 'Interactive Tree' }).click()
    await centred(page, 'P0 Big')
    const start = Date.now()
    await page.getByLabel('Descendants').selectOption('All')
    await page.getByRole('button', { name: 'Fit to screen' }).click()
    await page.waitForFunction(() => document.querySelector('[data-far-cards]')?.dataset.farCards === '3001')
    const drawn = Date.now() - start
    await shot(page, 'phase3-large.png')
    // The whole tree as a file.
    const exportStart = Date.now()
    await page.getByRole('main').getByRole('button', { name: 'Export', exact: true }).click()
    const opened = Date.now() - exportStart
    await dialog(page).getByRole('img', { name: /Preview/ }).waitFor({ timeout: 30_000 })
    const previewed = Date.now() - exportStart
    await dialog(page).getByLabel('Save as', { exact: true }).selectOption({ label: 'PDF or print: one page' })
    const path = join(dir, 'big.pdf')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    }, path)
    await dialog(page).getByRole('button', { name: 'Save PDF' }).click()
    await page.getByText(`Saved to ${path}`).waitFor({ timeout: 30_000 })
    console.log(`  3,000 people: export window in ${opened} ms, preview in ${previewed} ms, PDF saved after ${Date.now() - exportStart} ms, ${Math.round(readFileSync(path).length / 1024)} KB`)
    // Zooms between the whole tree and single cards, and back.
    const frames = await page.evaluate(async () => {
      const svg = document.querySelector('[data-far-cards]').ownerSVGElement
      let count = 0
      const end = performance.now() + 2000
      while (performance.now() < end) {
        svg.dispatchEvent(new WheelEvent('wheel', { deltaY: count % 100 < 50 ? -90 : 90, clientX: 700, clientY: 400, cancelable: true }))
        await new Promise(requestAnimationFrame)
        count++
      }
      return count / 2
    })
    console.log(`  3,000 people: whole tree in ${drawn} ms, zooming at ${frames} frames a second`)
    assert(frames > 20)
    await app.close()
    assert.deepEqual(problems, [])
  },

  async 'profile, family, photo, search and reopening'(dir) {
    let { app, page, problems } = await open(dir)
    await addFirst(page, { 'First name': 'Thomas', 'Last name (at birth)': 'Example', 'Birth date': '10 April 1861', 'Birth place': 'Testtown', 'Death date': 'abt 1936' })
    await page.getByRole('heading', { name: 'Thomas Example' }).waitFor()
    await page.getByText('1861–1936').waitFor()
    await page.getByText('Home person').waitFor()

    // Two relationships, each with its own child.
    const family = card(page, 'Family')
    await family.getByRole('button', { name: 'Partner', exact: true }).click()
    await submit(page, { 'First name': 'Mary', 'Last name (at birth)': 'First', Relationship: 'Divorced', 'Marriage date': '1885' })
    await family.getByRole('button', { name: 'Partner', exact: true }).click()
    await submit(page, { 'First name': 'Anne', 'Last name (at birth)': 'Second', Relationship: 'Married', 'Marriage date': '1895' })
    for (const [index, child] of ['John', 'Kate'].entries()) {
      await family.getByRole('button', { name: 'Add child here' }).nth(index).click()
      assert.equal(await dialog(page).getByLabel('Last name (at birth)').inputValue(), 'Example')
      await submit(page, { 'First name': child, 'Birth date': index ? '1897' : '1887' })
    }
    const groups = family.locator('.border-l-2')
    assert.match(await groups.nth(0).innerText(), /Divorced[\s\S]*Mary First[\s\S]*John Example/)
    assert.match(await groups.nth(1).innerText(), /Married[\s\S]*Anne Second[\s\S]*Kate Example/)

    await card(page, 'Life events').getByRole('button', { name: 'Add event' }).click()
    await submit(page, { Job: 'Shoemaker', Date: '1901' }, 'Save')
    await card(page, 'Sources').getByRole('button', { name: 'Add source' }).click()
    await submit(page, { Title: '1901 census', 'Web link': 'example.com/census', 'What it proves': 'Occupation, 1901' }, 'Save')
    await card(page, 'Sources').getByText('Occupation, 1901').waitFor()

    // A stand-in for the file picker.
    const photo = join(dir, 'Portrait.png')
    await page.screenshot({ path: photo })
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, photo)
    await page.getByRole('button', { name: 'Add a photo' }).click()
    const picture = page.getByRole('button', { name: 'Portrait' }).locator('img')
    await picture.scrollIntoViewIfNeeded()
    await page.waitForFunction(() => [...document.images].length === 2 && [...document.images].every((i) => i.naturalWidth > 0))

    await page.getByLabel('Life sketch').last().fill('Typed just before closing.')
    await shot(page, 'phase2-light.png')
    // Close straight away, with the text box still in use.
    await app.close()

    ;({ app, page } = await open(dir))
    await page.getByRole('heading', { name: 'Thomas Example' }).waitFor()
    assert.equal(await page.getByLabel('Life sketch').last().inputValue(), 'Typed just before closing.')
    await page.getByRole('button', { name: 'Switch light or dark' }).click()
    await page.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches)
    await shot(page, 'phase2-dark.png')
    await page.keyboard.press('Control+f')
    await page.keyboard.type('kate')
    await page.getByRole('option', { name: /Kate Example.*child of Thomas Example and Anne Second/ }).waitFor()
    await shot(page, 'phase2-search.png')
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Kate Example' }).waitFor()
    await card(page, 'Family').getByRole('button', { name: 'Parent', exact: true }).click()
    await shot(page, 'phase2-form.png')
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'detached' })
    await app.close()
    assert.deepEqual(problems, [])
  },

  async 'undo, delete and unfinished forms'(dir) {
    const { app, page, problems } = await open(dir)
    await addFirst(page, { 'First name': 'Ann', 'Last name (at birth)': 'Example' })
    await card(page, 'Family').getByRole('button', { name: 'Sibling', exact: true }).click()
    await submit(page, { 'First name': 'Bob' })
    await page.getByRole('button', { name: 'Delete Ann Example' }).click()
    assert.deepEqual(await names(page), ['Bob Example'])
    await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
    assert.deepEqual(await names(page), ['Ann Example', 'Bob Example'])
    await page.keyboard.press('Control+z')
    assert.deepEqual(await names(page), ['Ann Example'])
    await page.keyboard.press('Control+y')
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+Shift+z')
    assert.equal((await names(page)).length, 2)

    // Closing with a form open keeps the app open.
    await page.getByRole('button', { name: 'Add person' }).click()
    await dialog(page).getByLabel('First name').fill('Half typed')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    await page.getByText('Save or cancel the open form').waitFor()
    assert.equal(await dialog(page).getByLabel('First name').inputValue(), 'Half typed')
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'detached' })
    await app.close()
    assert.deepEqual(problems, [])
  },

  async 'sudden power-off'(dir) {
    let { app, page } = await open(dir)
    await addFirst(page, { 'First name': 'Saved', 'Last name (at birth)': 'Person' })
    await page.getByRole('heading', { name: 'Saved Person' }).waitFor()
    await saved(page)
    kill(running.get(dir))
    await new Promise((r) => setTimeout(r, 1000))
    ;({ app, page } = await open(dir))
    assert.deepEqual(await names(page), ['Saved Person'])
    await app.close()
  },

  async 'damaged tree file'(dir) {
    let { app, page } = await open(dir)
    await addFirst(page, { 'First name': 'Rescued', 'Last name (at birth)': 'Person' })
    await saved(page)
    await app.close()
    writeFileSync(join(dir, 'data', 'tree.db'), 'damaged '.repeat(1000))
    ;({ app, page } = await open(dir))
    await page.getByRole('alert').getByText('restored from the backup').waitFor()
    assert.deepEqual(await names(page), ['Rescued Person'])
    await app.close()
    assert(readdirSync(join(dir, 'data')).some((f) => f.startsWith('tree-damaged-')))
  }
}

// Name part of a check to run only that one.
const only = process.argv[3] ?? ''
/** Several at once to save time, but not so many that they slow each other down. */
const AT_ONCE = 5
const waiting = Object.entries(checks).filter(([name]) => name.includes(only))
const results = []
const runOne = async ([name, check]) => {
    const dir = mkdtempSync(join(tmpdir(), 'mycrann-app-'))
    try {
      const limit = new Promise((_, fail) => setTimeout(() => fail(new Error('Took over a minute')), 60_000).unref())
      await Promise.race([check(dir), limit])
      console.log(`PASS ${name}`)
      return true
    } catch (error) {
      console.error(`FAIL ${name}\n`, error)
      return false
    } finally {
      if (running.has(dir)) kill(running.get(dir))
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
      } catch (error) {
        console.warn(`Could not remove ${dir}: ${error.message}`)
      }
    }
  }
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) results.push(await runOne(next))
  })
)
process.exit(results.every(Boolean) ? 0 : 1)
