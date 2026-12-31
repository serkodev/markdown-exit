/**
 * markdown-exit notes:
 * - add 'table' to ParentType
 */

// Parser state class

import type { Parser } from '..'
import type { Nesting } from '../../token'
import type { MarkdownExitEnv } from '../../types/shared'
import type { BlockRule } from './parser_block'
import { isSpace } from '../../common/utils'
import { Token } from '../../token'

export default class StateBlock<T extends Parser = Parser> {
  src: string

  /**
   * link to parser instance
   */
  md: T

  env: MarkdownExitEnv

  //
  // Internal state vartiables
  //

  tokens: Token[]

  /**
   * line begin offsets for fast jumps
   */
  bMarks: number[] = []
  /**
   * line end offsets for fast jumps
   */
  eMarks: number[] = []
  /**
   * offsets of the first non-space characters (tabs not expanded)
   */
  tShift: number[] = []
  /**
   * indents for each line (tabs expanded)
   */
  sCount: number[] = []

  /**
   * An amount of virtual spaces (tabs expanded) between beginning
   * of each line (bMarks) and real beginning of that line.
   *
   * It exists only as a hack because blockquotes override bMarks
   * losing information in the process.
   *
   * It's used only when expanding tabs, you can think about it as
   * an initial tab length, e.g. bsCount=21 applied to string `\t123`
   * means first tab should be expanded to 4-21%4 === 3 spaces.
   */
  bsCount: number[] = []

  // block parser variables

  /**
   * required block content indent (for example, if we are
   * inside a list, it would be positioned after list marker)
   */
  blkIndent: number = 0
  /**
   * line index in src
   */
  line: number = 0
  /**
   * lines count
   */
  lineMax: number = 0
  /**
   * loose/tight mode for lists
   */
  tight: boolean = false
  /**
   * indent of the current list block (-1 if there isn't any)
   */
  listIndent: number = -1

  /**
   * The current line may continue a paragraph after a link reference definition.
   * Built-in rules use this flag to match the CommonMark spec in edge cases
   * such as lazy continuation lines in blockquotes. Most plugins can ignore it.
   * To leave continuation lines to the paragraph, a block rule can return false
   * when `state.afterReference && !silent`.
   */
  afterReference: boolean = false

  /**
   * used in lists to determine if they interrupt a paragraph
   */
  parentType: BlockRule | 'root' | (string & {}) = 'root'

  level: number = 0

  /**
   * re-export Token class to use in block rules
   */
  Token = Token

  constructor(src: string, md: T, env: MarkdownExitEnv, tokens: Token[]) {
    this.src = src
    this.md = md
    this.env = env
    this.tokens = tokens

    // Create caches
    // Generate markers.
    const s = this.src
    const len = s.length

    for (let start = 0; start < len;) {
      const lineEnd = s.indexOf('\n', start)
      const end = lineEnd === -1 ? len : lineEnd
      let indent = 0
      let offset = 0
      let pos = start

      while (pos < end) {
        const ch = s.charCodeAt(pos)
        if (isSpace(ch)) {
          indent++
          offset += (ch === 0x09) ? (4 - offset % 4) : 1
          pos++
          continue
        }
        break
      }

      // markdown-it does not count a whitespace-only last line without a newline
      if (lineEnd === -1 && pos === end)
        break

      this.bMarks.push(start)
      this.eMarks.push(end)
      this.tShift.push(indent)
      this.sCount.push(offset)
      this.bsCount.push(0)

      start = end + 1
    }

    // Push fake entry to simplify cache bounds checks
    this.bMarks.push(s.length)
    this.eMarks.push(s.length)
    this.tShift.push(0)
    this.sCount.push(0)
    this.bsCount.push(0)

    this.lineMax = this.bMarks.length - 1 // don't count last fake line
  }

  /**
   * Push new token to "stream".
   */
  push(type: string, tag: string, nesting: Nesting): Token {
    const token = new Token(type, tag, nesting)
    token.block = true

    if (nesting < 0)
      this.level-- // closing tag
    token.level = this.level
    if (nesting > 0)
      this.level++ // opening tag

    this.tokens.push(token)
    return token
  }

  isEmpty(line: number): boolean {
    return this.bMarks[line] + this.tShift[line] >= this.eMarks[line]
  }

  skipEmptyLines(from: number): number {
    for (let max = this.lineMax; from < max; from++) {
      if (this.bMarks[from] + this.tShift[from] < this.eMarks[from]) {
        break
      }
    }
    return from
  }

  /**
   * Skip spaces from given position.
   */
  skipSpaces(pos: number): number {
    const src = this.src
    for (let max = src.length; pos < max; pos++) {
      const ch = src.charCodeAt(pos)
      if (!isSpace(ch))
        break
    }
    return pos
  }

  /**
   * Skip spaces from given position in reverse.
   */
  skipSpacesBack(pos: number, min: number): number {
    if (pos <= min)
      return pos

    const src = this.src
    while (pos > min) {
      const code = src.charCodeAt(--pos)
      if (!isSpace(code))
        return pos + 1
    }
    return pos
  }

  /**
   * Skip char codes from given position
   */
  skipChars(pos: number, code: number): number {
    const src = this.src
    for (let max = src.length; pos < max; pos++) {
      if (src.charCodeAt(pos) !== code)
        break
    }
    return pos
  }

  /**
   * Skip char codes reverse from given position - 1
   */
  skipCharsBack(pos: number, code: number, min: number): number {
    if (pos <= min)
      return pos

    const src = this.src
    while (pos > min) {
      if (code !== src.charCodeAt(--pos))
        return pos + 1
    }
    return pos
  }

  /**
   * cut lines range from source.
   */
  getLines(begin: number, end: number, indent: number, keepLastLF: boolean): string {
    if (begin >= end) {
      return ''
    }

    /* perf */// eslint-disable-next-line unicorn/no-new-array
    const queue = new Array<string>(end - begin)

    const src = this.src
    for (let i = 0, line = begin; line < end; line++, i++) {
      let lineIndent = 0
      const lineStart = this.bMarks[line]
      let first = lineStart
      let last

      if (line + 1 < end || keepLastLF) {
        // No need for bounds check because we have fake entry on tail.
        last = this.eMarks[line] + 1
      } else {
        last = this.eMarks[line]
      }

      while (first < last && lineIndent < indent) {
        const ch = src.charCodeAt(first)

        if (isSpace(ch)) {
          if (ch === 0x09) {
            lineIndent += 4 - (lineIndent + this.bsCount[line]) % 4
          } else {
            lineIndent++
          }
        } else if (first - lineStart < this.tShift[line]) {
          // patched tShift masked characters to look like spaces (blockquotes, list markers)
          lineIndent++
        } else {
          break
        }

        first++
      }

      if (lineIndent > indent) {
        // partially expanding tabs in code blocks, e.g '\t\tfoobar'
        // with indent=2 becomes '  \tfoobar'
        queue[i] = ' '.repeat(lineIndent - indent) + this.src.slice(first, last)
      } else {
        queue[i] = this.src.slice(first, last)
      }
    }

    return queue.join('')
  }
}
