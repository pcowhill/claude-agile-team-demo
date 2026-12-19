import type { PanelArrangement, PanelNode } from '../lib/panelLayout'
import { LIST_LAYOUT, LIST_NARROW_LAYOUT } from './listLayout'

// A module apart from `listLayout.ts`, which the Playwright config reads in
// Node and so imports nothing from the app: these need the app's layout types.

/**
 * The seed's tree as a fresh value, and its narrow-window twin (the
 * library, the preview and the Timeline List stacked in one column): the
 * default arrangements until #1143 changes them. Unit tests of layout
 * operations (closing, docking, resizing) run on these, so they keep
 * testing the same trees whatever the default becomes.
 */
export function listLayout(narrow = false): PanelNode {
  return JSON.parse(JSON.stringify((narrow ? LIST_NARROW_LAYOUT : LIST_LAYOUT).root)) as PanelNode
}

/** `listLayout` with nothing closed. */
export function listArrangement(narrow = false): PanelArrangement {
  return { root: listLayout(narrow), restore: {} }
}
