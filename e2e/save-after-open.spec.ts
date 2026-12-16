import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { chooseFromFileMenu } from './fileMenu'

/**
 * Save after Open (#1074, from customer feedback #1071): a project opened
 * through File ▾ › Open Project… is written back to the file it came from
 * by Save, with no save picker and no save-mode dialog. Both File System
 * Access pickers are stubbed at the browser-API boundary, as `save.spec.ts`
 * stubs the save picker, because automation cannot drive the real ones.
 * The open picker hands out one handle, `trip.bvep`, whose file holds
 * whatever bytes the test put in `__fsa.openBytes` and whose writes are
 * captured. The browser's write-permission prompt is stubbed to grant.
 */

interface FsaState {
  savePickerCalls: number
  openPickerCalls: number
  permissionRequests: number
  /** Writes through the save picker's handle, base64. */
  saves: string[]
  /** Writes through the opened file's handle, base64. */
  openedSaves: string[]
  /** What the opened file holds, base64. */
  openBytes: string
}

const fsa = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fsa: FsaState }).__fsa)

async function stubPickers(page: Page) {
  await page.addInitScript(() => {
    const state: FsaState = {
      savePickerCalls: 0,
      openPickerCalls: 0,
      permissionRequests: 0,
      saves: [],
      openedSaves: [],
      openBytes: '',
    }
    ;(window as unknown as { __fsa: FsaState }).__fsa = state
    /** A writable whose closed contents land in `into`, base64. */
    const capturing = (into: string[]) => () => {
      const chunks: Uint8Array[] = []
      return Promise.resolve({
        write: (data: Uint8Array) => {
          chunks.push(data)
          return Promise.resolve()
        },
        close: () => {
          let binary = ''
          for (const chunk of chunks) for (const byte of chunk) binary += String.fromCharCode(byte)
          into.push(btoa(binary))
          return Promise.resolve()
        },
      })
    }
    const win = window as unknown as Record<string, unknown>
    win.showSaveFilePicker = () => {
      state.savePickerCalls += 1
      return Promise.resolve({ name: 'picked.bvep', createWritable: capturing(state.saves) })
    }
    win.showOpenFilePicker = () => {
      state.openPickerCalls += 1
      let permission: PermissionState = 'prompt'
      return Promise.resolve([
        {
          name: 'trip.bvep',
          getFile: () =>
            Promise.resolve(
              new File([Uint8Array.from(atob(state.openBytes), (c) => c.charCodeAt(0))], 'trip.bvep', {
                type: 'application/gzip',
              }),
            ),
          queryPermission: () => Promise.resolve(permission),
          requestPermission: () => {
            state.permissionRequests += 1
            permission = 'granted'
            return Promise.resolve(permission)
          },
          createWritable: capturing(state.openedSaves),
        },
      ])
    }
  })
}

/** Records a ~1.2 s WebM in-browser so the import probe accepts it. */
async function recordWebm(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve()
    })
    recorder.start()
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const draw = () => {
        ctx.fillStyle = '#3a6'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (performance.now() - start > 1200) resolve()
        else requestAnimationFrame(draw)
      }
      draw()
    })
    recorder.stop()
    await stopped
    let binary = ''
    for (const byte of new Uint8Array(await new Blob(chunks).arrayBuffer())) binary += String.fromCharCode(byte)
    return btoa(binary)
  })
  return Buffer.from(base64, 'base64')
}

/** Gunzips and parses a saved project in the page. */
const readProject = (page: Page, base64: string) =>
  page.evaluate(async (base64) => {
    const stream = new DecompressionStream('gzip')
    const writer = stream.writable.getWriter()
    void writer.write(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)))
    void writer.close()
    return JSON.parse(await new Response(stream.readable).text()) as {
      schemaVersion: number
      media?: Record<string, unknown>
      timeline: { entries: { outPoint: number }[] }
    }
  }, base64)

test('Save after Open Project… rewrites the opened file in place, with no picker and no mode dialog (#1074)', async ({
  page,
}) => {
  await stubPickers(page)
  await page.goto('./')

  // A project to open: one clip on the timeline, saved embedded.
  const webm = await recordWebm(page)
  await page
    .getByTestId('clip-file-input')
    .setInputFiles([{ name: 'first.webm', mimeType: 'video/webm', buffer: webm }])
  await page.getByRole('button', { name: 'Add first.webm to timeline' }).click()
  await page.getByRole('button', { name: 'Save (unsaved changes)' }).click()
  await page.getByRole('dialog', { name: 'Save project' }).getByRole('button', { name: 'Save…' }).click()
  await expect(page.getByText('Saved as picked.bvep')).toBeVisible()
  const saved = (await fsa(page)).saves[0]
  await page.evaluate((bytes) => {
    ;(window as unknown as { __fsa: FsaState }).__fsa.openBytes = bytes
  }, saved)

  // Start over, then open that file through File ▾ › Open Project….
  await chooseFromFileMenu(page, 'New Project')
  await expect(page.getByRole('button', { name: 'Add first.webm to timeline' })).toHaveCount(0)
  await chooseFromFileMenu(page, 'Open Project…')
  const outField = page.getByRole('spinbutton', {
    name: 'Trim out point of first.webm at position 1 in seconds',
  })
  await expect(outField).toBeVisible()
  expect((await fsa(page)).openPickerCalls).toBe(1)

  // The customer's flow (#1071): an edit, then Save.
  await outField.fill('0.8')
  await outField.blur()
  await page.getByRole('button', { name: 'Save (unsaved changes)' }).click()
  await expect(page.getByText('Saved as trip.bvep')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible()

  const state = await fsa(page)
  // No save picker beyond the first project's own save, one permission
  // request, and the bytes went to the opened file's handle.
  expect(state.savePickerCalls).toBe(1)
  expect(state.permissionRequests).toBe(1)
  expect(state.saves).toHaveLength(1)
  expect(state.openedSaves).toHaveLength(1)
  const written = await readProject(page, state.openedSaves[0])
  expect(written.timeline.entries[0].outPoint).toBe(0.8)
  // The opened file's own mode: it was embedded, so it stays embedded.
  expect(written.schemaVersion).toBe(2)
  expect(Object.keys(written.media ?? {})).toHaveLength(1)

  // Ctrl+S writes the same file again, asking nothing.
  await outField.fill('0.7')
  await outField.blur()
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await fsa(page)).openedSaves.length).toBe(2)
  expect((await fsa(page)).savePickerCalls).toBe(1)
  expect((await fsa(page)).permissionRequests).toBe(1)

  // What was written reopens as the edited project.
  await page.evaluate(() => {
    const state = (window as unknown as { __fsa: FsaState }).__fsa
    state.openBytes = state.openedSaves[1]
  })
  await chooseFromFileMenu(page, 'New Project')
  await expect(outField).toHaveCount(0)
  await chooseFromFileMenu(page, 'Open Project…')
  await expect(outField).toHaveValue('0.7')
})
