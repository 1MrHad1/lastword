import { reactive } from 'vue'
import { runQuery } from './search'
import type { Filters, Project } from './types'

/**
 * A search that is slow on purpose.
 *
 * The index is local, so without this every query would answer in under a
 * millisecond and nothing interesting could ever be demonstrated. Real latency
 * is not a constant either: it varies per request, which is the whole reason
 * responses arrive out of order.
 */
export const network = reactive({
  minMs: 120,
  maxMs: 1500,
  /** Failure rate for the error path. */
  failureRate: 0,
})

/**
 * A fixed sequence of latencies for the scripted demo, consumed one per
 * request.
 *
 * Random latency produces the race most of the time but not every time, and a
 * reviewer who clicks the button once and sees nothing go wrong has learned
 * the opposite of the intended lesson. This picks one ordinary scenario, a
 * slow first request and a fast last one, so it reproduces every run. The
 * panel says that is what it is doing. Typing it yourself still uses the
 * random latency above.
 */
const scripted: number[] = []

export function scriptLatencies(values: readonly number[]): void {
  scripted.length = 0
  scripted.push(...values)
}

export function latency(): number {
  const next = scripted.shift()
  if (next !== undefined) return next
  return Math.round(network.minMs + Math.random() * Math.max(0, network.maxMs - network.minMs))
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('aborted', 'AbortError'))
      return
    }

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    function onAbort() {
      clearTimeout(timer)
      reject(new DOMException('aborted', 'AbortError'))
    }

    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export interface RunnerStats {
  /** How long the last completed request took, in ms. */
  lastMs: number
  total: number
}

/**
 * `getProjects` is a function, not an array, so the runner can be wired up
 * before the index has finished downloading. Until it lands the search simply
 * finds nothing, which keeps the "not ready yet" case out of the composable
 * and out of every component.
 */
export function createRunner(getProjects: () => readonly Project[], stats: RunnerStats) {
  return async (filters: Filters, signal: AbortSignal): Promise<Project[]> => {
    const ms = latency()
    await wait(ms, signal)

    if (Math.random() < network.failureRate) {
      throw new Error('The search service did not answer.')
    }

    stats.lastMs = ms
    stats.total += 1
    return runQuery(getProjects(), filters, Date.now()).map((r) => r.project)
  }
}
