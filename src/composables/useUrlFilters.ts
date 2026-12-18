import { ref, watch, type Ref } from 'vue'
import { DEFAULT_FILTERS, type Filters, type SortKey } from '@/lib/types'

/**
 * Filters live in the URL.
 *
 * A search result you cannot send to somebody is half a feature, and a back
 * button that throws away what you typed is worse than no history at all. The
 * URL is the source of truth; the ref is a view of it.
 *
 * Writes use replaceState rather than pushState, because one history entry per
 * keystroke turns the back button into a typing replay.
 */

const SORTS: readonly SortKey[] = ['relevance', 'stars', 'recent']

export function parseFilters(search: string): Filters {
  const params = new URLSearchParams(search)
  const sort = params.get('sort')
  const minStars = Number(params.get('stars'))

  return {
    query: params.get('q') ?? DEFAULT_FILTERS.query,
    minStars: Number.isFinite(minStars) && minStars > 0 ? Math.floor(minStars) : 0,
    topic: params.get('topic') || null,
    includeArchived: params.get('archived') === '1',
    sort: SORTS.includes(sort as SortKey) ? (sort as SortKey) : 'relevance',
  }
}

export function toSearch(filters: Filters): string {
  const params = new URLSearchParams()
  // Only non-default values, so a plain search stays a clean URL.
  if (filters.query) params.set('q', filters.query)
  if (filters.minStars > 0) params.set('stars', String(filters.minStars))
  if (filters.topic) params.set('topic', filters.topic)
  if (filters.includeArchived) params.set('archived', '1')
  if (filters.sort !== 'relevance') params.set('sort', filters.sort)

  const query = params.toString()
  return query ? `?${query}` : location.pathname
}

export function useUrlFilters(): Ref<Filters> {
  const filters = ref<Filters>(parseFilters(location.search))

  watch(
    filters,
    (next) => {
      const url = toSearch(next)
      if (url !== location.search && url !== location.pathname + location.search) {
        history.replaceState(null, '', url)
      }
    },
    { deep: true },
  )

  // Someone else drove the history: honour it rather than fight it.
  const onPop = () => {
    filters.value = parseFilters(location.search)
  }
  addEventListener('popstate', onPop)

  return filters
}
