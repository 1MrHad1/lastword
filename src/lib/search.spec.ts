import { describe, expect, it } from 'vitest'
import { runQuery, score, tokenise, topTopics } from './search'
import { DEFAULT_FILTERS, type Filters, type Project } from './types'

const NOW = Date.parse('2026-12-18T00:00:00Z')
const MONTH = 1000 * 60 * 60 * 24 * 30.44

function make(partial: Partial<Project> & { name: string }): Project {
  return {
    id: `${partial.owner ?? 'acme'}/${partial.name}`,
    owner: 'acme',
    description: '',
    stars: 100,
    topics: [],
    language: 'Vue',
    license: 'MIT',
    pushedAt: new Date(NOW - MONTH).toISOString(),
    archived: false,
    ...partial,
  }
}

function filters(overrides: Partial<Filters> = {}): Filters {
  return { ...DEFAULT_FILTERS, ...overrides }
}

function names(projects: readonly Project[]): string[] {
  return projects.map((p) => p.name)
}

describe('tokenise', () => {
  it('splits on anything that is not a letter or digit', () => {
    expect(tokenise('Vue-Router 4')).toEqual(['vue', 'router', '4'])
    expect(tokenise('  ')).toEqual([])
    expect(tokenise('vue.js/table')).toEqual(['vue', 'js', 'table'])
  })
})

describe('every term has to hit something', () => {
  const project = make({ name: 'vuetify', description: 'A material design framework' })

  it('scores a project that answers the whole query', () => {
    expect(score(project, ['vuetify'], NOW)).toBeGreaterThan(0)
    expect(score(project, ['vuetify', 'material'], NOW)).toBeGreaterThan(0)
  })

  it('scores zero when any single term misses', () => {
    // "vuetify table" must not return vuetify just because "vuetify" matched.
    expect(score(project, ['vuetify', 'table'], NOW)).toBe(0)
    expect(score(project, ['nonsense'], NOW)).toBe(0)
  })

  it('falls back to popularity when there is no query at all', () => {
    const big = make({ name: 'big', stars: 100_000 })
    const small = make({ name: 'small', stars: 10 })
    expect(score(big, [], NOW)).toBeGreaterThan(score(small, [], NOW))
  })
})

describe('what the query means beats how popular it is', () => {
  it('ranks an exact name match above a far more popular partial match', () => {
    const exact = make({ name: 'pinia', stars: 50 })
    const popular = make({ name: 'awesome-vue', stars: 200_000, description: 'pinia and more' })

    const got = runQuery([popular, exact], filters({ query: 'pinia' }), NOW)
    expect(names(got.map((r) => r.project))).toEqual(['pinia', 'awesome-vue'])
  })

  it('still uses popularity to break a tie', () => {
    const big = make({ name: 'table', owner: 'a', stars: 9000 })
    const small = make({ name: 'table', owner: 'b', stars: 9 })

    const got = runQuery([small, big], filters({ query: 'table' }), NOW)
    expect(got.map((r) => r.project.owner)).toEqual(['a', 'b'])
  })

  it('prefers a name match to a description mention', () => {
    const byName = make({ name: 'chart', stars: 100 })
    const byDescription = make({ name: 'widgets', description: 'chart helpers', stars: 100 })

    const got = runQuery([byDescription, byName], filters({ query: 'chart' }), NOW)
    expect(names(got.map((r) => r.project))).toEqual(['chart', 'widgets'])
  })

  it('treats a topic as a strong signal', () => {
    const tagged = make({ name: 'thing', topics: ['pinia'], stars: 100 })
    const mentioned = make({ name: 'other', description: 'uses pinia', stars: 100 })

    const got = runQuery([mentioned, tagged], filters({ query: 'pinia' }), NOW)
    expect(names(got.map((r) => r.project))).toEqual(['thing', 'other'])
  })
})

describe('archived and abandoned', () => {
  it('hides archived projects unless asked for', () => {
    const live = make({ name: 'live' })
    const dead = make({ name: 'dead', archived: true })

    expect(names(runQuery([live, dead], filters(), NOW).map((r) => r.project))).toEqual(['live'])
    expect(
      names(runQuery([live, dead], filters({ includeArchived: true }), NOW).map((r) => r.project)),
    ).toEqual(['live', 'dead'])
  })

  it('lets an archived project rank, but not win on equal footing', () => {
    const live = make({ name: 'thing', owner: 'a' })
    const dead = make({ name: 'thing', owner: 'b', archived: true })

    const got = runQuery([dead, live], filters({ query: 'thing', includeArchived: true }), NOW)
    expect(got.map((r) => r.project.owner)).toEqual(['a', 'b'])
  })

  it('nudges down something nobody has pushed to in years', () => {
    const fresh = make({ name: 'thing', owner: 'a', pushedAt: new Date(NOW - MONTH).toISOString() })
    const stale = make({
      name: 'thing',
      owner: 'b',
      pushedAt: new Date(NOW - 36 * MONTH).toISOString(),
    })

    const got = runQuery([stale, fresh], filters({ query: 'thing' }), NOW)
    expect(got.map((r) => r.project.owner)).toEqual(['a', 'b'])
  })
})

describe('filters', () => {
  const projects = [
    make({ name: 'small', stars: 50, topics: ['vue'] }),
    make({ name: 'medium', stars: 800, topics: ['vue', 'ui'] }),
    make({ name: 'large', stars: 9000, topics: ['nuxt'] }),
  ]

  it('applies a star floor', () => {
    const got = runQuery(projects, filters({ minStars: 500 }), NOW)
    expect(names(got.map((r) => r.project)).sort()).toEqual(['large', 'medium'])
  })

  it('applies a topic', () => {
    const got = runQuery(projects, filters({ topic: 'ui' }), NOW)
    expect(names(got.map((r) => r.project))).toEqual(['medium'])
  })

  it('combines a topic with a query', () => {
    const got = runQuery(projects, filters({ topic: 'vue', query: 'small' }), NOW)
    expect(names(got.map((r) => r.project))).toEqual(['small'])
  })
})

describe('sorting', () => {
  const projects = [
    make({ name: 'b', stars: 10, pushedAt: new Date(NOW - MONTH).toISOString() }),
    make({ name: 'a', stars: 900, pushedAt: new Date(NOW - 20 * MONTH).toISOString() }),
    make({ name: 'c', stars: 400, pushedAt: new Date(NOW - 0.2 * MONTH).toISOString() }),
  ]

  it('sorts by stars', () => {
    expect(names(runQuery(projects, filters({ sort: 'stars' }), NOW).map((r) => r.project))).toEqual(
      ['a', 'c', 'b'],
    )
  })

  it('sorts by most recently pushed', () => {
    expect(
      names(runQuery(projects, filters({ sort: 'recent' }), NOW).map((r) => r.project)),
    ).toEqual(['c', 'b', 'a'])
  })

  it('is stable: equal entries always come back in the same order', () => {
    const tied = [
      make({ name: 'x', owner: 'z', stars: 100 }),
      make({ name: 'x', owner: 'y', stars: 100 }),
      make({ name: 'x', owner: 'w', stars: 100 }),
    ]
    const once = runQuery(tied, filters({ query: 'x' }), NOW).map((r) => r.project.id)
    const again = runQuery([...tied].reverse(), filters({ query: 'x' }), NOW).map((r) => r.project.id)
    expect(again).toEqual(once)
  })
})

describe('purity', () => {
  it('does not mutate the projects it is given', () => {
    const projects = [make({ name: 'a' }), make({ name: 'b' })]
    const snapshot = structuredClone(projects)
    runQuery(projects, filters({ query: 'a' }), NOW)
    expect(projects).toEqual(snapshot)
  })

  it('does not reorder the caller is array', () => {
    const projects = [make({ name: 'z', stars: 1 }), make({ name: 'a', stars: 9999 })]
    runQuery(projects, filters({ sort: 'stars' }), NOW)
    expect(names(projects)).toEqual(['z', 'a'])
  })
})

describe('topTopics', () => {
  it('returns the commonest topics first', () => {
    const projects = [
      make({ name: 'a', topics: ['vue', 'ui'] }),
      make({ name: 'b', topics: ['vue', 'ui'] }),
      make({ name: 'c', topics: ['vue'] }),
      make({ name: 'd', topics: ['nuxt'] }),
    ]
    expect(topTopics(projects)).toEqual(['vue', 'ui', 'nuxt'])
  })

  it('respects the limit', () => {
    const projects = [make({ name: 'a', topics: ['one', 'two', 'three'] })]
    expect(topTopics(projects, 2)).toHaveLength(2)
  })
})
