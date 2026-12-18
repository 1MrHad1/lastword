/**
 * The shape of the baked index.
 *
 * Deliberately narrow: every field here is rendered or searched. GitHub returns
 * about sixty per repository, and shipping the ones nothing reads cost 600KB of
 * the download before they were cut.
 */
export interface Project {
  readonly id: string
  readonly name: string
  readonly owner: string
  readonly description: string
  readonly stars: number
  readonly topics: readonly string[]
  readonly language: string | null
  readonly license: string | null
  /** ISO date, day precision. The time of day was never used. */
  readonly pushedAt: string | null
  readonly archived?: boolean
}

export interface Index {
  readonly harvestedAt: string
  readonly count: number
  readonly projects: readonly Project[]
}

export type SortKey = 'relevance' | 'stars' | 'recent'

export interface Filters {
  readonly query: string
  readonly minStars: number
  readonly topic: string | null
  readonly includeArchived: boolean
  readonly sort: SortKey
}

export const DEFAULT_FILTERS: Filters = {
  query: '',
  minStars: 0,
  topic: null,
  includeArchived: false,
  sort: 'relevance',
}
