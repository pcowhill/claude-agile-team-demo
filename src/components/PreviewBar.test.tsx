import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PreviewBar } from './PreviewBar'

describe('PreviewBar', () => {
  it('names the PR and says it is not the live app (#1087)', () => {
    render(<PreviewBar pr={123} />)
    expect(screen.getByRole('note', { name: 'Preview build' })).toHaveTextContent(
      /^Preview of PR #123, not the live app$/,
    )
  })
})
