import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SaveStyleResult } from '../lib/savedStyles'
import type { SettingsGroup } from '../lib/settingsClipboard'
import { SaveStyleDialog } from './SaveStyleDialog'

function setup(...results: SaveStyleResult[]) {
  const onSave = vi.fn<(name: string, chosen: SettingsGroup[], replace: boolean) => SaveStyleResult>(
    () => results.shift() ?? 'saved',
  )
  const onClose = vi.fn()
  render(<SaveStyleDialog name="a.mp4 at position 1" groups={['color', 'crop']} onSave={onSave} onClose={onClose} />)
  return { onSave, onClose }
}
const nameField = () => screen.getByRole('textbox', { name: 'Name' })
const saveButton = () => screen.getByRole('button', { name: 'Save' })

describe('Save style… (#1426)', () => {
  it('starts on the name with every group checked, and saves only with a name and a group', async () => {
    const { onSave, onClose } = setup()
    expect(nameField()).toHaveFocus()
    expect(saveButton()).toBeDisabled()
    await userEvent.type(nameField(), '   ')
    expect(saveButton()).toBeDisabled()
    await userEvent.type(nameField(), 'Webcam ')
    for (const box of screen.getAllByRole('checkbox')) {
      expect(box).toBeChecked()
      await userEvent.click(box)
    }
    expect(saveButton()).toBeDisabled()
    await userEvent.type(nameField(), '{Enter}')
    expect(onSave).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Crop' }))
    await userEvent.click(saveButton())
    expect(onSave.mock.calls).toEqual([['Webcam', ['crop'], false]])
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('asks before replacing; Escape there goes back to the name, and Replace replaces', async () => {
    const { onSave, onClose } = setup('exists', 'exists')
    await userEvent.type(nameField(), 'Webcam{Enter}')
    // The Enter that saved does not answer the question too.
    const question = () => screen.getByRole('dialog', { name: 'Replace the style Webcam?' })
    expect(question()).toBeVisible()
    await userEvent.keyboard('{Escape}')
    expect(nameField()).toHaveValue('Webcam')
    expect(nameField()).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()

    await userEvent.click(saveButton())
    await userEvent.click(within(question()).getByRole('button', { name: 'Replace' }))
    expect(onSave).toHaveBeenLastCalledWith('Webcam', ['color', 'crop'], true)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('says when the browser would not store it, and stays open', async () => {
    const { onClose } = setup('refused')
    await userEvent.type(nameField(), 'Webcam{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('This browser did not store the style.')
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })
})
