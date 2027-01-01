import type { PluginWithOptions } from '../src'
import type { Token } from '../src/token'
import type { MarkdownExitEnv } from '../src/types/shared'
import { assert, describe, expect, it } from 'vitest'
import MarkdownExit from '../src'

describe('aPI', () => {
  it('constructor', () => {
    assert.throws(() => {
      // @ts-expect-error throw
      MarkdownExit('bad preset')
    })

    // options should override preset
    const md = MarkdownExit('commonmark', { html: false })
    assert.strictEqual(md.render('<!-- -->'), '<p>&lt;!-- --&gt;</p>\n')
  })

  it('configure coverage', () => {
    const md = MarkdownExit()

    // conditions coverage
    // @ts-expect-error empty preset
    md.configure({})
    assert.strictEqual(md.render('123'), '<p>123</p>\n')

    assert.throws(() => {
      // @ts-expect-error throw
      md.configure()
    })
  })

  it('plugin', () => {
    let succeeded = false

    const plugin: PluginWithOptions<string> = function (_, opts) {
      if (opts === 'bar') {
        succeeded = true
      }
    }

    const md = MarkdownExit()

    md.use(plugin, 'foo')
    assert.strictEqual(succeeded, false)
    md.use(plugin, 'bar')
    assert.strictEqual(succeeded, true)
  })

  it('highlight', () => {
    const md = MarkdownExit({
      highlight(str) {
        return `<pre><code>==${str}==</code></pre>`
      },
    })

    assert.strictEqual(md.render('```\nhl\n```'), '<pre><code>==hl\n==</code></pre>\n')
  })

  it('highlight escape by default', () => {
    const md = MarkdownExit({
      highlight() {
        return ''
      },
    })

    assert.strictEqual(md.render('```\n&\n```'), '<pre><code>&amp;\n</code></pre>\n')
  })

  it('highlight arguments', () => {
    const md = MarkdownExit({
      highlight(str, lang, attrs) {
        assert.strictEqual(lang, 'a')
        assert.strictEqual(attrs, 'b  c  d')
        return `<pre><code>==${str}==</code></pre>`
      },
    })

    assert.strictEqual(md.render('``` a  b  c  d \nhl\n```'), '<pre><code>==hl\n==</code></pre>\n')
  })

  it('force hardbreaks', () => {
    const md = MarkdownExit({ breaks: true })

    assert.strictEqual(md.render('a\nb'), '<p>a<br>\nb</p>\n')
    md.set({ xhtmlOut: true })
    assert.strictEqual(md.render('a\nb'), '<p>a<br />\nb</p>\n')
  })

  it('xhtmlOut enabled', () => {
    const md = MarkdownExit({ xhtmlOut: true })

    assert.strictEqual(md.render('---'), '<hr />\n')
    assert.strictEqual(md.render('![]()'), '<p><img src="" alt="" /></p>\n')
    assert.strictEqual(md.render('a  \\\nb'), '<p>a  <br />\nb</p>\n')
  })

  it('xhtmlOut disabled', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.render('---'), '<hr>\n')
    assert.strictEqual(md.render('![]()'), '<p><img src="" alt=""></p>\n')
    assert.strictEqual(md.render('a  \\\nb'), '<p>a  <br>\nb</p>\n')
  })

  it('bulk enable/disable rules in different chains', () => {
    const md = MarkdownExit()

    const was = {
      core: md.core.ruler.getRules('').length,
      block: md.block.ruler.getRules('').length,
      inline: md.inline.ruler.getRules('').length,
    }

    // Disable 2 rule in each chain & compare result
    md.disable(['block', 'inline', 'code', 'fence', 'emphasis', 'entity'])

    const now = {
      core: md.core.ruler.getRules('').length + 2,
      block: md.block.ruler.getRules('').length + 2,
      inline: md.inline.ruler.getRules('').length + 2,
    }

    assert.deepEqual(was, now)

    // Enable the same rules back
    md.enable(['block', 'inline', 'code', 'fence', 'emphasis', 'entity'])

    const back = {
      core: md.core.ruler.getRules('').length,
      block: md.block.ruler.getRules('').length,
      inline: md.inline.ruler.getRules('').length,
    }

    assert.deepEqual(was, back)
  })

  it('bulk enable/disable with errors control', () => {
    const md = MarkdownExit()

    assert.throws(() => {
      md.enable(['link', 'code', 'invalid'])
    })
    assert.throws(() => {
      md.disable(['link', 'code', 'invalid'])
    })
    assert.doesNotThrow(() => {
      md.enable(['link', 'code'])
    })
    assert.doesNotThrow(() => {
      md.disable(['link', 'code'])
    })
  })

  it('bulk enable/disable should understand strings', () => {
    const md = MarkdownExit()

    md.disable('emphasis')
    assert(md.renderInline('_foo_'), '_foo_')

    md.enable('emphasis')
    assert(md.renderInline('_foo_'), '<em>foo</em>')
  })

  it('input type check', () => {
    const md = MarkdownExit()

    assert.throws(
      // @ts-expect-error throw
      () => { md.render(null) },
      /Input data should be a String/,
    )
  })
})

describe('plugins', () => {
  it('should not loop infinitely if all rules are disabled', () => {
    const md = MarkdownExit()

    md.inline.ruler.enableOnly([])
    md.inline.ruler2.enableOnly([])
    md.block.ruler.enableOnly([])

    assert.throws(() => md.render(' - *foo*\n - `bar`'), /none of the block rules matched/)
  })

  it('should not loop infinitely if inline rule doesn\'t increment pos', () => {
    const md = MarkdownExit()

    md.inline.ruler.after('text', 'custom', (state/* , silent */) => {
      if (state.src.charCodeAt(state.pos) !== 0x40/* @ */)
        return false
      return true
    })

    assert.throws(() => md.render('foo@bar'), /inline rule didn't increment state.pos/)
    assert.throws(() => md.render('[foo@bar]()'), /inline rule didn't increment state.pos/)
  })

  it('should not loop infinitely if block rule doesn\'t increment pos', () => {
    const md = MarkdownExit()

    md.block.ruler.before('paragraph', 'custom', (state, startLine/* , endLine, silent */) => {
      const pos = state.bMarks[startLine] + state.tShift[startLine]
      if (state.src.charCodeAt(pos) !== 0x40/* @ */)
        return false
      return true
    }, { alt: ['paragraph'] })

    assert.throws(() => md.render('foo\n@bar\nbaz'), /block rule didn't increment state.line/)
    assert.throws(() => md.render('foo\n\n@bar\n\nbaz'), /block rule didn't increment state.line/)
  })
})

describe('misc', () => {
  it('should scan the text inside matched and unmatched brackets only once', () => {
    const md = MarkdownExit()
    const skipToken = md.inline.skipToken
    let scans = 0

    md.inline.skipToken = function (state) {
      if (state.src[state.pos] === 'x')
        scans++
      skipToken.call(this, state)
    }

    assert.strictEqual(md.renderInline('![[[x]]](i) [[[x'), '<img src="i" alt="[[x]]"> [[[x')
    assert.strictEqual(scans, 2)
  })

  it('should replace NULL characters', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.render('foo\u0000bar'), '<p>foo\uFFFDbar</p>\n')
  })

  it('should correctly parse strings without tailing \n', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.render('123'), '<p>123</p>\n')
    assert.strictEqual(md.render('123\n'), '<p>123</p>\n')

    assert.strictEqual(md.render('    codeblock'), '<pre><code>codeblock\n</code></pre>\n')
    assert.strictEqual(md.render('    codeblock\n'), '<pre><code>codeblock\n</code></pre>\n')
  })

  it('should keep invalid entity references in link destinations and titles', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('[a](/x&ampfoo;y&#000000065; "t&notit;")'),
      '<p><a href="/x&amp;ampfoo;y&amp;#000000065;" title="t&amp;notit;">a</a></p>\n',
    )
  })

  // Intentional difference: markdown-it decodes these outside of plain text.
  // CommonMark allows at most 7 decimal or 6 hexadecimal digits.
  it('should keep numeric entities of 9 or more digits literal in link destinations, titles and fence info', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('[a](/&#000000065;&#x000000041; "&#000000065;&#x000000041;")'),
      '<p><a href="/&amp;#000000065;&amp;#x000000041;" title="&amp;#000000065;&amp;#x000000041;">a</a></p>\n',
    )
    assert.strictEqual(
      md.render('~~~ &#000000065;&#x000000041;\n~~~'),
      '<pre><code class="language-&amp;#000000065;&amp;#x000000041;"></code></pre>\n',
    )

    // The longest valid forms are decoded
    assert.strictEqual(
      md.render('[a](/&#0000065;&#x000041; "&#0000065;&#x000041;")'),
      '<p><a href="/AA" title="AA">a</a></p>\n',
    )
    assert.strictEqual(
      md.render('~~~ &#0000065;&#x000041;\n~~~'),
      '<pre><code class="language-AA"></code></pre>\n',
    )
  })

  it('should keep unknown entity names literal', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('&pm1; &acy1; [a](/x&pm1;y "t&acy1;")'),
      '<p>&amp;pm1; &amp;acy1; <a href="/x&amp;pm1;y" title="t&amp;acy1;">a</a></p>\n',
    )
  })

  it('should not decode Object.prototype keys as entities', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('&constructor; &toString; [a](/&hasOwnProperty; "&valueOf;")'),
      '<p>&amp;constructor; &amp;toString; <a href="/&amp;hasOwnProperty;" title="&amp;valueOf;">a</a></p>\n',
    )
  })

  it('should ignore a trailing whitespace-only line without a newline', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.render('```\na\n  '), '<pre><code>a\n</code></pre>\n')
    // The same line counts when a newline ends it
    assert.strictEqual(md.render('```\na\n  \n'), '<pre><code>a\n  \n</code></pre>\n')

    const listMap = (src: string) => md.parse(src).find(t => t.type === 'bullet_list_open')!.map
    assert.deepEqual(listMap('-\n\n '), [0, 2])
    assert.deepEqual(listMap('- a\n\n\t'), [0, 2])
    assert.deepEqual(listMap('- a\n\n\t\n'), [0, 3])
  })

  it('should quickly exit on empty string', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.render(''), '')
  })

  it('should parse inlines only', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.renderInline('a *b* c'), 'a <em>b</em> c')
  })

  it('renderer should have pluggable inline and block rules', () => {
    const md = MarkdownExit()

    md.renderer.rules.em_open = () => '<it>'
    md.renderer.rules.em_close = () => '</it>'
    md.renderer.rules.paragraph_open = () => '<par>'
    md.renderer.rules.paragraph_close = () => '</par>'

    assert.strictEqual(md.render('*b*'), '<par><it>b</it></par>')
  })

  it('zero preset should disable everything', () => {
    const md = MarkdownExit('zero')

    assert.strictEqual(md.render('___foo___'), '<p>___foo___</p>\n')
    assert.strictEqual(md.renderInline('___foo___'), '___foo___')

    md.enable('emphasis')

    assert.strictEqual(md.render('___foo___'), '<p><em><strong>foo</strong></em></p>\n')
    assert.strictEqual(md.renderInline('___foo___'), '<em><strong>foo</strong></em>')
  })

  it('should correctly check block termination rules when those are disabled (#13)', () => {
    const md = MarkdownExit('zero')

    assert.strictEqual(md.render('foo\nbar'), '<p>foo\nbar</p>\n')
  })

  it('should normalize CR to LF', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('# test\r\r - hello\r - world\r'),
      md.render('# test\n\n - hello\n - world\n'),
    )
  })

  it('should normalize CR+LF to LF', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('# test\r\n\r\n - hello\r\n - world\r\n'),
      md.render('# test\n\n - hello\n - world\n'),
    )
  })

  it('should escape surrogate pairs (coverage)', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.render('\\\uD835\uDC9C'), '<p>\\\uD835\uDC9C</p>\n')
    assert.strictEqual(md.render('\\\uD835x'), '<p>\\\uD835x</p>\n')
    assert.strictEqual(md.render('\\\uD835'), '<p>\\\uD835</p>\n')
  })

  it('should store reference labels in token metadata', () => {
    const md = MarkdownExit()
    const tokens = md.parse('[text][foo bar]\n\n![alt][FOO   BAR]\n\n[Foo Bar]: /url')
    const inlineTokens = tokens.filter(token => token.type === 'inline')

    expect(inlineTokens[0].children![0].meta).toEqual({ label: 'FOO BAR' })
    expect(inlineTokens[1].children![0].meta).toEqual({ label: 'FOO BAR' })
  })

  it('should strip reference definition tokens by default', () => {
    const md = MarkdownExit()
    const src = '[foo]: /url\n\ntext'

    assert.deepEqual(md.parse(src).filter(t => t.type === 'reference_definition'), [])

    md.core.ruler.disable('strip_references')
    const tokens = md.parse(src).filter(t => t.type === 'reference_definition')

    assert.strictEqual(tokens.length, 1)
    assert.deepEqual(tokens[0].map, [0, 1])
    assert.strictEqual(tokens[0].info, 'FOO')
    expect(tokens[0].meta).toEqual({ label: 'FOO', title: '', href: '/url' })
  })

  it('should not affect line breaks with reference definition tokens', () => {
    const md = MarkdownExit()
    md.core.ruler.disable('strip_references')

    assert.strictEqual(md.render('- [foo]: /url'), '<ul>\n<li></li>\n</ul>\n')
    assert.strictEqual(md.render('> [foo]: /url'), '<blockquote></blockquote>\n')
    assert.strictEqual(md.render('> [foo]: /url\n> bar'), '<blockquote>\n<p>bar</p>\n</blockquote>\n')
    assert.strictEqual(
      md.render('- [foo]: /url\n\n  > bar'),
      '<ul>\n<li>\n<blockquote>\n<p>bar</p>\n</blockquote>\n</li>\n</ul>\n',
    )
  })

  it('should limit reference label to 999 characters', () => {
    const md = MarkdownExit()
    const env: MarkdownExitEnv = {}

    md.parse(`[${'a'.repeat(999)}]: /url\n\n[${'b'.repeat(1000)}]: /url`, env)
    assert.deepEqual(Object.keys(env.references!), ['A'.repeat(999)])
  })

  it('should limit shortcut and collapsed reference labels to 999 code points', () => {
    const md = MarkdownExit()
    const valid = `😀${'a'.repeat(998)}`
    const tooLong = `${valid} ` // Both labels normalize to the same key.
    const def = `\n\n[${valid}]: /url`

    assert.strictEqual(md.render(`[${valid}]${def}`), `<p><a href="/url">${valid}</a></p>\n`)
    assert.strictEqual(md.render(`[${tooLong}]${def}`), `<p>[${tooLong}]</p>\n`)

    assert.strictEqual(md.render(`![${valid}][]${def}`), `<p><img src="/url" alt="${valid}"></p>\n`)
    assert.strictEqual(md.render(`![${tooLong}][]${def}`), `<p>![${tooLong}][]</p>\n`)
  })

  it('should block shortcut references only up to 999 code points in the second label, #1226', () => {
    const md = MarkdownExit()
    const valid = '😀'.repeat(999)
    const tooLong = 'a'.repeat(1000)

    assert.strictEqual(
      md.render(`[foo][${valid}]\n\n[foo]: /url`),
      `<p>[foo][${valid}]</p>\n`,
    )
    assert.strictEqual(
      md.render(`![foo][${tooLong}]\n\n[foo]: /url`),
      `<p><img src="/url" alt="foo">[${tooLong}]</p>\n`,
    )
  })

  it('should share the reference budget across links, images and paragraphs', () => {
    const md = MarkdownExit()
    // Each [a] costs 49999 characters, leaving room for exactly one [b].
    const title = 'x'.repeat(49997)
    const src = `[a]: /a "${title}"\n[b]: /b\n\n[![a]][a]\n\n[a] ![a] [b] [b]`

    assert.strictEqual(
      md.render(src).replaceAll(title, '...'),
      '<p><a href="/a" title="..."><img src="/a" alt="a" title="..."></a></p>\n' +
      '<p>[a] ![a] <a href="/b">b</a> [b]</p>\n',
    )
  })

  it('should initialize the reference budget once per core parse', () => {
    const md = MarkdownExit()
    const env: MarkdownExitEnv = { references: { A: { href: '/a', title: '' } } }
    const tokens: Token[] = []

    md.inline.parse('[a]', md, env, tokens)
    assert.strictEqual(tokens[0].type, 'link_open')
    assert.strictEqual(env.referenceBudget, undefined)

    md.parseInline('[a]'.padEnd(120000, 'x'), env)
    assert.strictEqual(env.referenceBudget, 119998)
    md.parseInline('[a]', env)
    assert.strictEqual(env.referenceBudget, 99998)
  })

  it('should require whitespace before reference title continued on next line', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('- [ref]: <url>"open\n  close"'),
      '<ul>\n<li>[ref]: &lt;url&gt;&quot;open\nclose&quot;</li>\n</ul>\n',
    )
    assert.strictEqual(
      md.render('[ref]: <url> "open\nclose"\n\n[ref]'),
      '<p><a href="url" title="open\nclose">ref</a></p>\n',
    )
  })

  it('should roll back reference definition when next-line empty title has trailing text', () => {
    const md = MarkdownExit()

    assert.strictEqual(
      md.render('[foo]: /url\n"" ok\n\n[foo]'),
      '<p>&quot;&quot; ok</p>\n<p><a href="/url">foo</a></p>\n',
    )
    assert.strictEqual(
      md.render('[foo]: /url\n\'\' ok\n\n[foo]'),
      '<p>\'\' ok</p>\n<p><a href="/url">foo</a></p>\n',
    )
    assert.strictEqual(
      md.render('[foo]: /url\n() ok\n\n[foo]'),
      '<p>() ok</p>\n<p><a href="/url">foo</a></p>\n',
    )
    assert.strictEqual(
      md.render('[foo]: /url "" ok\n\n[foo]'),
      '<p>[foo]: /url &quot;&quot; ok</p>\n<p>[foo]</p>\n',
    )
    assert.strictEqual(
      md.render('[foo]: /url\n""\n\n[foo]'),
      '<p><a href="/url">foo</a></p>\n',
    )

    md.core.ruler.disable('strip_references')
    const tokens = md.parse('[foo]: /url\n"" ok\n\n[foo]').filter(t => t.type === 'reference_definition')
    assert.strictEqual(tokens.length, 1)
    assert.deepEqual(tokens[0].map, [0, 1])
  })

  it('should allow disabling references and setext headings independently', () => {
    const md = MarkdownExit()
    assert.strictEqual(md.disable('reference').render('[r]: /u\n---'), '<h2>[r]: /u</h2>\n')

    md.enable('reference').disable('lheading')
    assert.strictEqual(md.render('[r]:\n===\n\n[r]'), '<p><a href="===">r</a></p>\n')
  })

  it('should share the budget for autocompleted cells across tables', () => {
    const md = MarkdownExit()
    const src = 'a|b\n-|-\nx\n\na|b\n-|-\ny|z|extra\nw'
    const tokens: Token[] = []

    md.block.parse(src, md, { tableCellBudget: 1 }, tokens)

    // The first table uses the last cell. The extra column cannot replenish it.
    const tables = tokens.filter(t => t.type === 'table_open')
    assert.deepEqual(tables.map(t => t.map), [[0, 3], [4, 7]])
  })

  it('should join text tokens inside image alt', () => {
    const md = MarkdownExit()

    assert.strictEqual(md.render('![a \\* b](/u)'), '<p><img src="/u" alt="a * b"></p>\n')

    assert.strictEqual(md.render('![a &amp; b](/u)'), '<p><img src="/u" alt="a &amp; b"></p>\n')

    assert.strictEqual(md.render('![a &lt; b](/u)'), '<p><img src="/u" alt="a &lt; b"></p>\n')

    assert.strictEqual(md.render('![a \\* *b* &amp; c](/u)'), '<p><img src="/u" alt="a * b &amp; c"></p>\n')

    assert.strictEqual(
      md.render('![outer ![a \\* b &amp; c](/inner)](/outer)'),
      '<p><img src="/outer" alt="outer a * b &amp; c"></p>\n',
    )

    assert.strictEqual(
      md.render('![l1 ![l2 ![a \\* &lt; b](/l3)](/l2)](/l1)'),
      '<p><img src="/l1" alt="l1 l2 a * &lt; b"></p>\n',
    )
  })
})

describe('linkify', () => {
  it('should match links without protocol when enabled (and auto-add protocol)', () => {
    const md = MarkdownExit({ linkify: true })

    md.linkify.set({ fuzzyLink: true })

    assert.strictEqual(
      md.render('www.example.org'),
      '<p><a href="http://www.example.org">www.example.org</a></p>\n',
    )
  })

  it('should normalize IDN in fuzzy links', () => {
    const md = MarkdownExit({ linkify: true })

    md.linkify.set({ fuzzyLink: true })

    assert.strictEqual(
      md.render('test xn--n3h.net foo'),
      '<p>test <a href="http://xn--n3h.net">\u2603.net</a> foo</p>\n',
    )
  })

  it('regression test, invalid link', () => {
    const md = MarkdownExit({ linkify: true })

    md.linkify.set({ fuzzyLink: true })

    // An invalid match could leave the inline parser at the same position
    // and cause an infinite loop.
    assert.strictEqual(
      md.render('i.org[x[x][xx: htt://a.b://a'),
      '<p><a href="http://i.org">i.org</a>[x[x][xx: htt://a.b://a</p>\n',
    )
  })
})

describe('url normalization', () => {
  it('should be overridable', () => {
    const md = MarkdownExit({ linkify: true })

    md.normalizeLink = function (url) {
      assert(url.match(/example\.com/), 'wrong url passed')
      return 'LINK'
    }
    md.normalizeLinkText = function (url) {
      assert(url.match(/example\.com/), 'wrong url passed')
      return 'TEXT'
    }

    assert.strictEqual(md.render('foo@example.com'), '<p><a href="LINK">TEXT</a></p>\n')
    assert.strictEqual(md.render('http://example.com'), '<p><a href="LINK">TEXT</a></p>\n')
    assert.strictEqual(md.render('<foo@example.com>'), '<p><a href="LINK">TEXT</a></p>\n')
    assert.strictEqual(md.render('<http://example.com>'), '<p><a href="LINK">TEXT</a></p>\n')
    assert.strictEqual(md.render('[test](http://example.com)'), '<p><a href="LINK">test</a></p>\n')
    assert.strictEqual(md.render('![test](http://example.com)'), '<p><img src="LINK" alt="test"></p>\n')
  })
})

describe('links validation', () => {
  it('override validator, disable everything', () => {
    const md = MarkdownExit({ linkify: true })

    md.validateLink = () => false

    assert.strictEqual(md.render('foo@example.com'), '<p>foo@example.com</p>\n')
    assert.strictEqual(md.render('http://example.com'), '<p>http://example.com</p>\n')
    assert.strictEqual(md.render('<foo@example.com>'), '<p>&lt;foo@example.com&gt;</p>\n')
    assert.strictEqual(md.render('<http://example.com>'), '<p>&lt;http://example.com&gt;</p>\n')
    assert.strictEqual(md.render('[test](http://example.com)'), '<p>[test](http://example.com)</p>\n')
    assert.strictEqual(md.render('![test](http://example.com)'), '<p>![test](http://example.com)</p>\n')
  })
})

describe('maxNesting', () => {
  it('block parser should not nest above limit', () => {
    const md = MarkdownExit({ maxNesting: 2 })
    assert.strictEqual(
      md.render('>foo\n>>bar\n>>>baz'),
      '<blockquote>\n<p>foo</p>\n<blockquote></blockquote>\n</blockquote>\n',
    )
  })

  it('inline parser should not nest above limit', () => {
    const md = MarkdownExit({ maxNesting: 1 })
    assert.strictEqual(
      md.render('[`foo`]()'),
      '<p><a href="">`foo`</a></p>\n',
    )
  })

  it('inline nesting coverage', () => {
    const md = MarkdownExit({ maxNesting: 2 })
    assert.strictEqual(
      md.render('[[[[[[[[[[[[[[[[[[foo]()'),
      '<p>[[[[[[[[[[[[[[[[[[foo]()</p>\n',
    )
  })
})

describe('smartquotes', () => {
  const md = MarkdownExit({
    typographer: true,

    // all strings have different length to make sure
    // we didn't accidentally count the wrong one
    quotes: ['[[[', ']]', '(((((', '))))'],
  })

  it('should support multi-character quotes', () => {
    assert.strictEqual(
      md.render('"foo" \'bar\''),
      '<p>[[[foo]] (((((bar))))</p>\n',
    )
  })

  it('should support nested multi-character quotes', () => {
    assert.strictEqual(
      md.render('"foo \'bar\' baz"'),
      '<p>[[[foo (((((bar)))) baz]]</p>\n',
    )
  })

  it('should support multi-character quotes in different tags', () => {
    assert.strictEqual(
      md.render('"a *b \'c *d* e\' f* g"'),
      '<p>[[[a <em>b (((((c <em>d</em> e)))) f</em> g]]</p>\n',
    )
  })
})

describe('ordered list info', () => {
  const md = MarkdownExit()

  function type_filter(tokens: Token[], type: string) {
    return tokens.filter(t => t.type === type)
  }

  it('should mark ordered list item tokens with info', () => {
    let tokens = md.parse('1. Foo\n2. Bar\n20. Fuzz')
    assert.strictEqual(type_filter(tokens, 'ordered_list_open').length, 1)
    tokens = type_filter(tokens, 'list_item_open')
    assert.strictEqual(tokens.length, 3)
    assert.strictEqual(tokens[0].info, '1')
    assert.strictEqual(tokens[0].markup, '.')
    assert.strictEqual(tokens[1].info, '2')
    assert.strictEqual(tokens[1].markup, '.')
    assert.strictEqual(tokens[2].info, '20')
    assert.strictEqual(tokens[2].markup, '.')

    tokens = md.parse(' 1. Foo\n2. Bar\n  20. Fuzz\n 199. Flp')
    assert.strictEqual(type_filter(tokens, 'ordered_list_open').length, 1)
    tokens = type_filter(tokens, 'list_item_open')
    assert.strictEqual(tokens.length, 4)
    assert.strictEqual(tokens[0].info, '1')
    assert.strictEqual(tokens[0].markup, '.')
    assert.strictEqual(tokens[1].info, '2')
    assert.strictEqual(tokens[1].markup, '.')
    assert.strictEqual(tokens[2].info, '20')
    assert.strictEqual(tokens[2].markup, '.')
    assert.strictEqual(tokens[3].info, '199')
    assert.strictEqual(tokens[3].markup, '.')
  })
})

describe('token attributes', () => {
  it('.attrJoin', () => {
    const md = MarkdownExit()

    const tokens = md.parse('```')
    const t = tokens[0]

    t.attrJoin('class', 'foo')
    t.attrJoin('class', 'bar')

    assert.strictEqual(
      md.renderer.render(tokens, md.options),
      '<pre><code class="foo bar"></code></pre>\n',
    )
  })

  it('.attrSet', () => {
    const md = MarkdownExit()

    const tokens = md.parse('```')
    const t = tokens[0]

    t.attrSet('class', 'foo')

    assert.strictEqual(
      md.renderer.render(tokens, md.options),
      '<pre><code class="foo"></code></pre>\n',
    )

    t.attrSet('class', 'bar')

    assert.strictEqual(
      md.renderer.render(tokens, md.options),
      '<pre><code class="bar"></code></pre>\n',
    )
  })

  it('.attrGet', () => {
    const md = MarkdownExit()

    const tokens = md.parse('```')
    const t = tokens[0]

    assert.strictEqual(t.attrGet('myattr'), null)

    t.attrSet('myattr', 'myvalue')

    assert.strictEqual(t.attrGet('myattr'), 'myvalue')
  })
})

describe('markdown-exit references', () => {
  const md = MarkdownExit()
  md.core.ruler.disable('strip_references')

  it('reference as hidden info', () => {
    const fixture = `\`\`\`js
console.log(1)
\`\`\`
[//]: js

\`\`\`ts
console.log(2)
\`\`\`
[//]: ts
`
    const tokens = md.parse(fixture)

    const firstRefIndex = tokens.findIndex(token => token.type === 'reference_definition')
    if (firstRefIndex === -1)
      throw new Error('No reference token found')
    const firstRef = tokens[firstRefIndex]
    expect(firstRef.info).toEqual('//')
    expect(tokens[firstRefIndex - 1].info).toEqual(firstRef.meta.href)

    const secondRefIndex = tokens.findIndex(
      (token, index) => index > firstRefIndex && token.type === 'reference_definition',
    )
    if (secondRefIndex === -1)
      throw new Error('No reference token found')
    const secondRef = tokens[secondRefIndex]
    expect(secondRef.info).toEqual('//')
    expect(tokens[secondRefIndex - 1].info).toEqual(secondRef.meta.href)
  })
})
