export interface MarkdownExitEnv {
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
