import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type { Filters, Project } from '@/lib/types'

/**
 * The reason this project exists.
 *
 * Searching as somebody types means several requests are in flight at once,
 * and the network does not promise to answer them in the order you asked. Type
 * "vue", then "vuetify". If the slower answer to "vue" lands after the faster
 * answer to "vuetify", the naive version overwrites the right results with the
 * wrong ones:
 *
 *     watch(query, async (q) => {
 *       results.value = await fetchResults(q)   // whichever lands last wins
 *     })
 *
 * The screen then shows a confident list of results for a question the person
 * stopped asking two keystrokes ago. It is invisible on a fast connection, it
 * is reliable on a bad one, and it is the most common bug in search interfaces.
 *
 * Debouncing does not fix it. Debouncing sends fewer requests; it does not put
 * them in order, and two requests 300ms apart still race when one takes 1.4s
 * and the other takes 200ms.
 *
 * Two things fix it, and both are needed:
 *
 *   1. A sequence number. Every request is issued with one, and a response is
 *      applied only if nothing newer has been issued since. This is what
 *      actually guarantees correctness.
 *   2. An AbortController. Cancelling the outgoing request stops work nobody
 *      wants. It is an optimisation, not the guarantee: abort is not
 *      instantaneous, and a response already sitting in the microtask queue
 *      will still arrive.
 *
 * `guard` turns rule 1 off so the bug can be watched happening. It is a demo
 * switch. There is no version of shipping it set to false.
 */

export interface SearchRunner {
  (filters: Filters, signal: AbortSignal): Promise<Project[]>
}

export interface UseSearchOptions {
  filters: Ref<Filters>
  run: SearchRunner
  debounceMs?: number
}

export function useSearch({ filters, run, debounceMs = 140 }: UseSearchOptions) {
  const results = shallowRef<Project[]>([])

  /** The query the visible results actually answer. */
  const answering = ref('')
  const inFlight = ref(0)
  const dropped = ref(0)
  const lastError = ref<string | null>(null)

  /** Demo switch. True is the only correct value. */
  const guard = ref(true)

  let issued = 0
  let newestApplied = 0
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  /** Does the list on screen answer the question in the box? */
  const honest = computed(() => answering.value === filters.value.query)

  async function execute(snapshot: Filters): Promise<void> {
    const sequence = ++issued

    // Cancellation is part of the guard, not a separate feature. The naive
    // implementation this is contrasted against has no AbortController at all,
    // so turning the guard off has to drop both halves or the demo would be
    // cancelling the very response it is trying to show you arriving late.
    if (guard.value) controller?.abort()
    controller = new AbortController()
    const signal = controller.signal

    inFlight.value += 1
    try {
      const found = await run(snapshot, signal)

      // The guard. A response is applied only when nothing newer has been
      // issued since it was asked for. Without it, last-to-land wins.
      if (guard.value && sequence <= newestApplied) {
        dropped.value += 1
        return
      }

      newestApplied = Math.max(newestApplied, sequence)
      results.value = found
      answering.value = snapshot.query
      lastError.value = null
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      // A stale failure must not overwrite a newer success either.
      if (guard.value && sequence <= newestApplied) return
      lastError.value = error instanceof Error ? error.message : 'Search failed.'
    } finally {
      inFlight.value -= 1
    }
  }

  watch(
    filters,
    (next) => {
      clearTimeout(timer)
      const snapshot = { ...next }
      timer = setTimeout(() => void execute(snapshot), debounceMs)
    },
    { immediate: true, deep: true },
  )

  onScopeDispose(() => {
    clearTimeout(timer)
    controller?.abort()
  })

  function resetCounters(): void {
    dropped.value = 0
  }

  /**
   * Turning the guard back on has to re-sync, not just stop dropping.
   *
   * While it was off, `newestApplied` kept moving with whatever landed last,
   * so it can be ahead of what is on screen. Re-running from the current
   * filters is what makes the box and the list agree again.
   */
  function setGuard(on: boolean): void {
    guard.value = on
    if (on) void execute({ ...filters.value })
  }

  return {
    results,
    answering,
    inFlight,
    dropped,
    lastError,
    guard,
    honest,
    setGuard,
    resetCounters,
  }
}
