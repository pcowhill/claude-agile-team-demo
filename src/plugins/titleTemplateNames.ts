/**
 * What the Title templates plugin names the shape groups it places (#860).
 * This module is top-level `src/plugins/` wiring, part of the entry bundle
 * and exempt from the plugin-chunk check: the plugin's guide walkthrough
 * (#1307) must see that a title was placed without loading the plugin's
 * lazy chunk. `titleTemplates/templates.test.ts` holds the two together.
 */
const TITLE_TEMPLATE_GROUPS: ReadonlySet<string> = new Set([
  'Lower third',
  'Minimal lower third',
  'Bold lower third',
  'Outlined lower third',
  'Chapter card',
  'Minimal chapter card',
  'Bold chapter card',
  'Outlined chapter card',
  'End card',
  'Bold end card',
  'Outlined end card',
  'Before / after',
  'Before / after split',
  'Bold before / after',
  'Call-out',
])

/** Whether a shape group has a name the plugin gives; a step badge's group is named for its number. */
export const isTitleTemplateGroup = (name: string): boolean => TITLE_TEMPLATE_GROUPS.has(name) || /^Step \d+$/.test(name)
