import type { MarkdownExitOptions } from '../src/index'
import crypto from 'node:crypto'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import MarkdownExit from '../src/index'

// The vitest timeout cannot interrupt synchronous code, so a pattern with
// exponential cost would hang the run instead of failing. The vm timeout can.
function render(str: string, options?: MarkdownExitOptions): string {
  return vm.runInNewContext('render()', { render: () => MarkdownExit(options).render(str) }, { timeout: 5000 })
}

function test_pattern(str: string, options?: MarkdownExitOptions) {
  expect(render(str, options)).toBeTruthy()
}

// Raw HTML patterns are meaningless without `html: true`. Prepend a tag
// to make sure HTML is really enabled.
function test_html_pattern(str: string) {
  const result = render(`<b>${str}`, { html: true })
  expect(result.startsWith('<p><b>'), 'HTML must be enabled').toBe(true)
}

/* eslint-disable prefer-template */
describe('cmark', () => {
  it.runIf(process.env.TEST_CMARK_SOURCE)('verify original source crc (run if TEST_CMARK_SOURCE=1)', async () => {
    const url = 'https://raw.githubusercontent.com/commonmark/cmark/master/test/pathological_tests.py'
    const response = await fetch(url)
    const src = await response.text()
    const src_md5 = crypto.createHash('md5').update(src).digest('hex')
    expect(src_md5).toMatchInlineSnapshot(`"9e6cec252ac114875f11d479742a326c"`)
  })

  it('nested inlines', () => {
    test_pattern('*'.repeat(60000) + 'a' + '*'.repeat(60000))
  })

  it('nested strong emph', () => {
    test_pattern('*a **a '.repeat(5000) + 'b' + ' a** a*'.repeat(5000))
  })

  it('many emph closers with no openers', () => {
    test_pattern('a_ '.repeat(30000))
  })

  it('many emph openers with no closers', () => {
    test_pattern('_a '.repeat(30000))
  })

  it('many link closers with no openers', () => {
    test_pattern('a]'.repeat(10000))
  })

  it('many link openers with no closers', () => {
    test_pattern('[a'.repeat(10000))
  })

  it('mismatched openers and closers', () => {
    test_pattern('*a_ '.repeat(50000))
  })

  it('commonmark/cmark#389', () => {
    test_pattern('*a '.repeat(20000) + '_a*_ '.repeat(20000))
  })

  it('openers and closers multiple of 3', () => {
    test_pattern('a**b' + ('c* '.repeat(50000)))
  })

  it('link openers and emph closers', () => {
    test_pattern('[ a_'.repeat(10000))
  })

  it('pattern [ (]( repeated', () => {
    test_pattern('[ (]('.repeat(40000))
  })

  it('pattern ![[]() repeated', () => {
    test_pattern('![[]()'.repeat(20000))
  })

  it('nested brackets', () => {
    test_pattern('['.repeat(20000) + 'a' + ']'.repeat(20000))
  })

  it('nested block quotes', () => {
    test_pattern('> '.repeat(50000) + 'a')
  })

  it('deeply nested lists', () => {
    test_pattern(Array.from({ length: 1000 }).fill(0).map((_, x) => '  '.repeat(x) + '* a\n').join(''))
  })

  it('u+0000 in input', () => {
    test_pattern('abc\u0000de\u0000'.repeat(100000))
  })

  it('backticks', () => {
    test_pattern(Array.from({ length: 3000 }).fill(0).map((_, x) => 'e' + '`'.repeat(x)).join(''))
  })

  it('unclosed links A', () => {
    test_pattern('[a](<b'.repeat(30000))
  })

  it('unclosed links B', () => {
    test_pattern('[a](b'.repeat(30000))
  })

  it('unclosed <!--, <?, <!A, <![CDATA[', () => {
    // Separate paragraphs, so each construct is scanned by a fresh inline state
    test_html_pattern([
      '</' + '<!--'.repeat(50000),
      '<?x'.repeat(130000),
      '<!A'.repeat(100000),
      '<![CDATA['.repeat(12000),
    ].join('\n\n<b>'))
  })

  it('empty lines in deeply nested lists', () => {
    test_pattern('- '.repeat(30000) + 'x' + '\n'.repeat(30000))
  })

  it('empty lines in deeply nested lists in blockquote', () => {
    test_pattern('> ' + '- '.repeat(30000) + 'x\n' + '>\n'.repeat(30000))
  })

  it('emph in deep blockquote', () => {
    test_pattern('>'.repeat(100000) + 'a*'.repeat(100000))
  })
})

describe('markdown-it', () => {
  it('sparse image label positions', () => {
    // Upstream repeats this 40000 times, which quadratic code finishes within the limit
    const src = ':![[^a][^a]'.repeat(120000)
    expect(render(src)).toBe(`<p>${src}</p>\n`)
  })

  it('sparse nested brackets', () => {
    // Exceed maxNesting (100) by one
    test_pattern(('['.repeat(101) + 'a'.repeat(1030)).repeat(1200))
  })

  it('sparse numeric reference labels', () => {
    const src = Array.from({ length: 800 * 180 }, (_, x) =>
      `[${1100 * Math.ceil((x + 1) / 180) - x % 180}]: a\n`).join('')
    // valid definitions render to nothing
    expect(render(src)).toBe('')
  })

  it('sparse smartquotes', () => {
    test_pattern(
      ('*a*a\n"'.repeat(171) + '*a*a' + '"'.repeat(171) + ' ').repeat(800),
      { typographer: true },
    )
  })

  it('nested images with nested brackets in the description', () => {
    // Stay below maxNesting (100). The definition enables shortcut reference lookups.
    const description = '['.repeat(49) + 'a\n'.repeat(100000) + ']'.repeat(49)
    test_pattern('!['.repeat(50) + description + '](u)'.repeat(50) + '\n\n[a]: /')
  })

  it('emphasis **_* pattern', () => {
    test_pattern('**_* '.repeat(50000))
  })

  it('backtick ``\\``\\`` pattern', () => {
    test_pattern('``\\'.repeat(50000))
  })

  it('autolinks <<<<...<<> pattern', () => {
    test_pattern('<'.repeat(400000) + '>')
  })

  it('hardbreak whitespaces pattern', () => {
    test_pattern('x' + ' '.repeat(150000) + 'x  \nx')
  })

  it('linkify trailing asterisks pattern (CVE-2026-2327)', () => {
    const md = MarkdownExit({ linkify: true })
    // This pattern would cause ReDoS with the old regex implementation
    // https://github.com/markdown-it/markdown-it/commit/4b4bbcae5e0990a5b172378e507b33a59012ed26
    const result = md.render('https://test.com?' + '*'.repeat(70000) + 'a')
    expect(result).toBeTruthy()
  }, 500)

  it('linkify emails separated by softbreaks', () => {
    test_pattern('ping a@b.co ok\n'.repeat(30000), { linkify: true })
  })

  it('linkify unregistered schemes', () => {
    test_pattern('a://'.repeat(70000), { linkify: true })
  })

  it('a lot of smartquotes', async () => {
    await test_pattern('"'.repeat(160000), { typographer: true })
  })

  it('smartquotes with mismatched opener and closer types', () => {
    test_pattern('"a '.repeat(100000) + 'b\' '.repeat(100000), { typographer: true })
    test_pattern('\'a '.repeat(100000) + 'b" '.repeat(100000), { typographer: true })
  })

  it('reference with multiline title', () => {
    test_pattern('[a]: /u "' + 'x\n'.repeat(300000))
    // a valid definition renders to nothing
    expect(MarkdownExit().render('[a]: /u "' + 'x\n'.repeat(300000) + '"')).toBe('')
  })

  it('html tag attributes separated by unicode spaces', () => {
    test_pattern('<b' + ' a=x\u00A0y'.repeat(50) + '=', { html: true })
  })

  it('reference with multiline label', () => {
    test_pattern('[' + 'a\n'.repeat(300000))
  })
})
