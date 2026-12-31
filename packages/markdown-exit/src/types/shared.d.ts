export interface MarkdownExitEnv {
  /**
   * Link reference definitions by normalized label. The parser creates this object.
   *
   * If you supply your own for untrusted input, do not pass a plain object such as `{}`.
   * Sparse numeric labels make inserts into it take quadratic time on V8. Create it the way
   * the `reference` block rule does, or forward reads and writes to a `Map` with a `Proxy`.
   */
  references?: Record<string, {
    title: string
    href: string
  }>
  /**
   * Remaining combined length of URLs and titles available for reference expansion.
   */
  referenceBudget?: number
  /**
   * Remaining number of cells that tables can autocomplete in this document.
   */
  tableCellBudget?: number

  [key: string | symbol]: any
}
