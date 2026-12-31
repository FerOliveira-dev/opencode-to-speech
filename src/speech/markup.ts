import { ANGLE_IDENTIFIER } from "./source.ts"

// HTML element names are markup, not placeholder identifiers. Attributes,
// closing/self-closing tags, comments and whole HTML blocks never match below.
export const HTML_ELEMENTS = new Set((
  "a abbr address area article aside audio b base bdi bdo blockquote body br button " +
  "canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt " +
  "em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html " +
  "i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript " +
  "object ol optgroup option output p picture pre progress q rp rt ruby s samp script search " +
  "section select slot small source span strong style sub summary sup table tbody td template " +
  "textarea tfoot th thead time title tr track u ul var video wbr svg math " +
  "acronym applet basefont big center dir font frame frameset marquee noembed noframes param " +
  "plaintext strike tt xmp"
).split(" "))

/** Preserve an isolated unknown <identifier>, never paired or standard HTML. */
export function isMarkupPlaceholder(text: string, before: string, after: string, context: string): boolean {
  const match = ANGLE_IDENTIFIER.exec(text)
  if (!match || HTML_ELEMENTS.has(match[1].toLowerCase())) return false
  if (/[\p{L}\p{N}_<>=!]$/u.test(before) || /^[\p{L}\p{N}_<>=!]/u.test(after)) return false
  const escaped = match[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return !new RegExp(`</${escaped}\\s*>`, "iu").test(context)
}

/** Preserve adjacent comparisons that the Markdown lexer also calls HTML. */
export function isAdjacentAngleComparison(text: string, before: string, after: string, context: string): boolean {
  const match = ANGLE_IDENTIFIER.exec(text)
  if (!match || !/[\p{L}\p{N}_]$/u.test(before) || !/^[\p{L}\p{N}_]/u.test(after)) return false
  if (/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i.test(match[1])) return false
  const escaped = match[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return !new RegExp(`</${escaped}\\s*>`, "iu").test(context)
}
