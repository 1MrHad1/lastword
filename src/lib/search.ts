import type { Filters, Project, SortKey } from './types'

/**
 * Ranking, as a pure function.
 *
 * Nothing in this file knows about Vue, the network, or the clock. Given the
 * same projects and the same filters it returns the same list in the same
 * order, which is the only reason the ordering is testable.
 */

const WORD = /[^a-z0-9]+/

export function tokenise(input: string): string[] {
  return input.toLowerCase().split(WORD).filter(Boolean)
}

/**
 * Popularity, flattened.
 *
 * Stars span four orders of magnitude, so using them raw means the top twenty
 * repositories win every query regardless of what was typed. `log10` keeps
 * popularity as a tiebreak rather than the whole answer.
 */
function popularity(stars: number): number {
  return Math.log10(Math.max(stars, 1) + 1)
}

/** Months since the last push, or a large number when it has never pushed. */
export function staleness(project: Project, now: number): number {
  if (!project.pushedAt) return 999
  const ms = now - Date.parse(project.pushedAt)
  return ms / (1000 * 60 * 60 * 24 * 30.44)
}

/**
 * How well one project answers one query. Zero means it does not.
 *
 * Every term has to hit something, so searching "vue table" cannot return a
 * project that is merely about Vue.
 */
export function score(project: Project, terms: readonly string[], now: number): number {
  let total: number

  if (terms.length === 0) {
    // Browsing rather than searching. Popularity is all there is to go on, but
    // the penalties below still apply: an empty query is not a reason to rank
    // an abandoned project level with a live one.
    total = popularity(project.stars) * 10
  } else {
    const name = project.name.toLowerCase()
    const owner = project.owner.toLowerCase()
    const description = project.description.toLowerCase()
    const topics = project.topics.map((t) => t.toLowerCase())

    total = 0

    for (const term of terms) {
      let best = 0

      if (name === term) best = 120
      else if (name.startsWith(term)) best = 70
      else if (name.includes(term)) best = 40

      if (owner === term) best = Math.max(best, 60)
      else if (owner.includes(term)) best = Math.max(best, 22)

      if (topics.includes(term)) best = Math.max(best, 55)
      else if (topics.some((t) => t.includes(term))) best = Math.max(best, 26)

      if (description.includes(term)) best = Math.max(best, 16)

      // One miss is a miss. The whole query has to be answered.
      if (best === 0) return 0
      total += best
    }

    total *= 1 + popularity(project.stars) / 8
  }

  // Archived projects still rank, they just stop winning.
  if (project.archived) total *= 0.45

  // A gentle nudge away from things abandoned years ago.
  const months = staleness(project, now)
  if (months > 24) total *= 0.75
  else if (months > 12) total *= 0.9

  return total
}

export interface Ranked {
  readonly project: Project
  readonly score: number
}

export function runQuery(
  projects: readonly Project[],
  filters: Filters,
  now: number,
): Ranked[] {
  const terms = tokenise(filters.query)

  const matched: Ranked[] = []
  for (const project of projects) {
    if (project.stars < filters.minStars) continue
    if (!filters.includeArchived && project.archived) continue
    if (filters.topic && !project.topics.includes(filters.topic)) continue

    const value = score(project, terms, now)
    if (value <= 0) continue
    matched.push({ project, score: value })
  }

  return sortRanked(matched, filters.sort, now)
}

function sortRanked(ranked: Ranked[], sort: SortKey, now: number): Ranked[] {
  const byStars = (a: Ranked, b: Ranked) => b.project.stars - a.project.stars
  // Ties broken by id so the order is stable, not whatever sort happened to do.
  const byId = (a: Ranked, b: Ranked) => a.project.id.localeCompare(b.project.id)

  if (sort === 'stars') return ranked.sort((a, b) => byStars(a, b) || byId(a, b))

  if (sort === 'recent') {
    return ranked.sort(
      (a, b) =>
        staleness(a.project, now) - staleness(b.project, now) || byStars(a, b) || byId(a, b),
    )
  }

  return ranked.sort((a, b) => b.score - a.score || byStars(a, b) || byId(a, b))
}

/** The topics worth offering as filters, commonest first. */
export function topTopics(projects: readonly Project[], limit = 24): string[] {
  const counts = new Map<string, number>()
  for (const project of projects) {
    for (const topic of project.topics) {
      counts.set(topic, (counts.get(topic) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([topic]) => topic)
}
