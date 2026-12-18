import type { ReactNode } from 'react'

/**
 * The preview transports' media-control icons (#1195, from the customer's
 * #1194): Play, Pause, Jump to previous cut and Jump to next cut, and
 * Loop playback beside them.
 *
 * They were the characters ▶ ⏸ ⏮ ⏭ (and ↻), which most text fonts lack, so a
 * fallback symbol font drew them, and that font's ascent and baseline
 * decided where the ink sat. On the customer's machine that was low in the
 * button; in CI's Chromium it happened to be centred (#472 met the same
 * thing with 💾). An SVG has no font metrics: the button's flex box
 * centres it (`.transport-icon` in PreviewPlayer.css), so it sits in the
 * middle whatever font the platform has. Each shape is drawn symmetric
 * about the viewBox's middle row, so its ink centre is the icon's centre.
 *
 * The icon is decoration: the button carries the name (its `aria-label`),
 * so the SVG is hidden from assistive technology. It is sized in `em`, so
 * it scales with the button's text like the glyph it replaces.
 */
export type TransportIconKind = 'play' | 'pause' | 'previous' | 'next' | 'loop'

const SHAPES: Record<TransportIconKind, ReactNode> = {
  play: <path d="M4.5 2 L13.5 8 L4.5 14 Z" />,
  pause: (
    <>
      <rect x="3.5" y="2.5" width="3.5" height="11" />
      <rect x="9" y="2.5" width="3.5" height="11" />
    </>
  ),
  // ⏮: a bar, then two triangles pointing at it.
  previous: (
    <>
      <rect x="1.5" y="3.5" width="2" height="9" />
      <path d="M9 3.5 L3.5 8 L9 12.5 Z" />
      <path d="M14.5 3.5 L9 8 L14.5 12.5 Z" />
    </>
  ),
  // ⏭: the mirror image.
  next: (
    <>
      <path d="M1.5 3.5 L7 8 L1.5 12.5 Z" />
      <path d="M7 3.5 L12.5 8 L7 12.5 Z" />
      <rect x="12.5" y="3.5" width="2" height="9" />
    </>
  ),
  // ↻: a clockwise arc open at the top, its arrowhead pointing into the gap.
  // The circle sits a little low so that the arrowhead above it and the
  // circle's bottom are the same distance from the middle row (2 and 14).
  loop: (
    <>
      <path d="M11.52 5.64 A4.6 4.6 0 1 1 7.2 4.07" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7.2 2 L9.8 4.07 L7.2 6.14 Z" />
    </>
  ),
}

export function TransportIcon({ kind }: { kind: TransportIconKind }) {
  return (
    <svg
      className="transport-icon"
      data-icon={kind}
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[kind]}
    </svg>
  )
}
