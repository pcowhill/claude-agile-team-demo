import { expect, test } from '@playwright/test'

/**
 * Record ▾'s sources in the customer's order and groups (#1287, from #1284):
 * the computer (Screen, System audio), a device (Webcam, Microphone), then
 * the mix (Screen + camera), with a separator between each group. Firefox
 * cannot share display audio (#579), so there the first group is Screen
 * alone. The menu only lists sources; nothing here starts a capture, so no
 * fake media is needed.
 */

test('Record ▾ lists Screen, System audio | Webcam, Microphone | Screen + camera, each separator between its two groups (#1287)', async ({
  page,
  browserName,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('./')
  await page.getByRole('button', { name: 'Record' }).click()
  const menu = page.getByRole('menu', { name: 'Recording sources' })
  await expect(menu).toBeVisible()

  // One page read: each node's role, text and vertical extent, in document
  // order, so the shape and the geometry come from the same render.
  const nodes = await menu.evaluate((panel) =>
    Array.from(panel.querySelectorAll('[role="menuitem"], [role="separator"]')).map((node) => {
      const box = node.getBoundingClientRect()
      return {
        name: node.getAttribute('role') === 'separator' ? '—' : (node.textContent ?? ''),
        top: box.top,
        bottom: box.bottom,
      }
    }),
  )

  const computer = browserName === 'chromium' ? ['Screen', 'System audio'] : ['Screen']
  expect(nodes.map((node) => node.name)).toEqual([
    ...computer,
    '—',
    'Webcam',
    'Microphone',
    '—',
    'Screen + camera',
  ])

  // Each separator lies between the last item of the group above it and
  // the first item of the group below: at or under the one's bottom, at or
  // over the other's top. 1px for sub-pixel rem edges, as `e2e/layout.ts`
  // allows. Measured in document order, so a separator drawn elsewhere
  // (moved by CSS, say) fails here even though the DOM order is right.
  for (const [index, node] of nodes.entries()) {
    if (node.name !== '—') continue
    const above = nodes[index - 1]
    const below = nodes[index + 1]
    const what = `the separator between ${above.name} and ${below.name}`
    expect(node.top, `${what}: top against ${above.name}'s bottom`).toBeGreaterThanOrEqual(above.bottom - 1)
    expect(node.bottom, `${what}: bottom against ${below.name}'s top`).toBeLessThanOrEqual(below.top + 1)
  }

  await menu.screenshot({ path: testInfo.outputPath('record-menu.png') })
})
