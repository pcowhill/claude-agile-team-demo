import type { PanelArrangement, PanelNode } from '../lib/panelLayout'
import { LIST_LAYOUT } from './listLayout'

// A module apart from `listLayout.ts`, which the Playwright config reads in
// Node and so imports nothing from the app: these need the app's layout types.

/**
 * The seed's tree as a fresh value, and its narrow-window twin: the default
 * arrangements before #1143, the library, the preview and the Timeline List
 * stacked in one column on a narrow window. Unit tests of layout operations
 * (closing, docking, resizing) run on these, so they keep testing the same
 * trees whatever the default becomes.
 */
export function listLayout(narrow = false): PanelNode {
  if (narrow) {
    return {
      kind: 'split',
      direction: 'column',
      sizes: [0.3, 0.35, 0.35],
      children: [
        { kind: 'panel', id: 'library' },
        { kind: 'panel', id: 'preview' },
        { kind: 'panel', id: 'timeline' },
      ],
    }
  }
  return JSON.parse(JSON.stringify(LIST_LAYOUT.root)) as PanelNode
}

/** `listLayout` with nothing closed. */
export function listArrangement(narrow = false): PanelArrangement {
  return { root: listLayout(narrow), restore: {} }
}
