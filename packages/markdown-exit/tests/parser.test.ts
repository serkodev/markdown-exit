import { describe, expect, it } from 'vitest'
import MarkdownExit from '../src'

describe('parse reference-style links', () => {
  const fixture = `[hobbit-hole][1]

[1]: https://en.wikipedia.org/wiki/Hobbit#Lifestyle "Hobbit lifestyles"`

  it('without env param (issue #6)', () => {
    const md = MarkdownExit()
    const result = md.parse(fixture)
    expect(result).toBeTruthy()
  })

  it('able to write input env', () => {
    const md = MarkdownExit()
    const env = {}
    const result = md.parse(fixture, env)
    expect(result).toBeTruthy()
    expect(env).toMatchInlineSnapshot(`
      {
        "referenceBudget": 99937,
        "references": {
          "1": {
            "href": "https://en.wikipedia.org/wiki/Hobbit#Lifestyle",
            "title": "Hobbit lifestyles",
          },
        },
      }
    `)
  })
})
