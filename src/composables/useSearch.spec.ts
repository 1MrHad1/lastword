import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref, type Ref } from 'vue'
import { useSearch } from './useSearch'
import { DEFAULT_FILTERS, type Filters, type Project } from '@/lib/types'

function project(name: string): Project {
  return {
    id: `acme/${name}`,
    name,
    owner: 'acme',
    description: '',
    stars: 1,
    topics: [],
    language: 'Vue',
    license: null,
    pushedAt: null,
    archived: false,
  }
}

interface Deferred {
  resolve: (projects: Project[]) => void
  reject: (error: unknown) => void
  signal: AbortSignal
}

/**
 * A fake network whose responses land exactly when the test says so, in
 * exactly the order the test chooses. A race you cannot control is a race you
 * cannot assert on.
 */
function controllable() {
  const calls = new Map<string, Deferred>()
  const order: string[] = []

  const run = (filters: Filters, signal: AbortSignal) =>
    new Promise<Project[]>((resolve, reject) => {
      order.push(filters.query)
      calls.set(filters.query, { resolve, reject, signal })
    })

  return {
    run,
    order,
    get: (query: string) => {
      const call = calls.get(query)
      if (!call) throw new Error(`no in-flight request for "${query}". Saw: ${order.join(', ')}`)
      return call
    },
  }
}

const scopes: Array<ReturnType<typeof effectScope>> = []

function mount(filters: Ref<Filters>, run: ReturnType<typeof controllable>['run']) {
  const scope = effectScope()
  scopes.push(scope)
  const api = scope.run(() => useSearch({ filters, run, debounceMs: 0 }))!
  return api
}

afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop()
})

/**
 * Let the debounce timer and any queued microtasks run.
 *
 * Not 1ms. Node clamps `setTimeout(fn, 0)` to 1ms, so a 1ms wait registered
 * before the composable's debounce timer fires first and the test looks at the
 * world one tick too early. Which is, in fairness, exactly the class of bug
 * this file is about.
 */
const settle = () => new Promise((r) => setTimeout(r, 12))

describe('a slow answer to an old question never wins', () => {
  it('applies the newest response', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    await settle()

    net.get('vue').resolve([project('vue')])
    await settle()

    expect(search.results.value.map((p) => p.name)).toEqual(['vue'])
    expect(search.answering.value).toBe('vue')
    expect(search.honest.value).toBe(true)
  })

  it('drops a stale response that lands after a newer one', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    await settle()

    filters.value = { ...filters.value, query: 'vuetify' }
    await settle()

    // The newer request answers first, as it would on a fast path.
    net.get('vuetify').resolve([project('vuetify')])
    await settle()
    expect(search.results.value.map((p) => p.name)).toEqual(['vuetify'])

    // Then the older one finally arrives. It must change nothing.
    net.get('vue').resolve([project('vue'), project('vue-router')])
    await settle()

    expect(search.results.value.map((p) => p.name)).toEqual(['vuetify'])
    expect(search.answering.value).toBe('vuetify')
    expect(search.honest.value).toBe(true)
    expect(search.dropped.value).toBe(1)
  })

  /**
   * The test that proves the test above is worth having.
   *
   * With the guard off the stale response wins, which is what the naive
   * implementation does every time. If this ever stops failing in the way it
   * describes, the one above has stopped testing anything.
   */
  it('lets the stale response win when the guard is off, which is the bug', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    search.setGuard(false)
    await settle()

    filters.value = { ...filters.value, query: 'vuetify' }
    await settle()

    net.get('vuetify').resolve([project('vuetify')])
    await settle()
    net.get('vue').resolve([project('vue')])
    await settle()

    // The box says vuetify. The list says vue. Nothing on screen admits it.
    expect(filters.value.query).toBe('vuetify')
    expect(search.results.value.map((p) => p.name)).toEqual(['vue'])
    expect(search.answering.value).toBe('vue')
    expect(search.honest.value).toBe(false)
  })

  it('re-syncs when the guard is turned back on', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    search.setGuard(false)
    await settle()

    filters.value = { ...filters.value, query: 'vuetify' }
    await settle()
    net.get('vuetify').resolve([project('vuetify')])
    await settle()
    net.get('vue').resolve([project('vue')])
    await settle()
    expect(search.honest.value).toBe(false)

    // Turning it back on must repair the screen, not merely stop breaking it.
    search.setGuard(true)
    await settle()
    net.get('vuetify').resolve([project('vuetify')])
    await settle()

    expect(search.honest.value).toBe(true)
    expect(search.answering.value).toBe('vuetify')
  })
})

describe('cancellation', () => {
  it('aborts the previous request when a newer one is issued', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    mount(filters, net.run)
    await settle()

    const first = net.get('vue')
    expect(first.signal.aborted).toBe(false)

    filters.value = { ...filters.value, query: 'vuetify' }
    await settle()

    expect(first.signal.aborted).toBe(true)
    expect(net.get('vuetify').signal.aborted).toBe(false)
  })

  it('does not cancel anything when the guard is off, because the naive version cannot', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    search.setGuard(false)
    await settle()

    const first = net.get('vue')
    filters.value = { ...filters.value, query: 'vuetify' }
    await settle()

    // Both requests are live. That is the point: the unguarded version has no
    // cancellation either, so the stale answer really is still coming.
    expect(first.signal.aborted).toBe(false)
    expect(search.inFlight.value).toBe(2)
  })

  it('treats an abort as a non-event rather than an error', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    await settle()

    const first = net.get('vue')
    filters.value = { ...filters.value, query: 'vuetify' }
    await settle()

    first.reject(new DOMException('aborted', 'AbortError'))
    await settle()

    // No error surfaced: the request did not fail, it was withdrawn.
    expect(search.lastError.value).toBeNull()
    // And it stopped counting itself, leaving only the request we still want.
    expect(search.inFlight.value).toBe(1)

    net.get('vuetify').resolve([project('vuetify')])
    await settle()
    expect(search.inFlight.value).toBe(0)
    expect(search.lastError.value).toBeNull()
  })

  it('does not let a stale failure clear a newer success', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    await settle()

    filters.value = { ...filters.value, query: 'vuetify' }
    await settle()

    net.get('vuetify').resolve([project('vuetify')])
    await settle()
    net.get('vue').reject(new Error('gateway timeout'))
    await settle()

    expect(search.lastError.value).toBeNull()
    expect(search.results.value.map((p) => p.name)).toEqual(['vuetify'])
  })
})

describe('debounce', () => {
  it('collapses a burst of keystrokes into one request', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: '' })
    const scope = effectScope()
    scopes.push(scope)
    scope.run(() => useSearch({ filters, run: net.run, debounceMs: 30 }))

    for (const query of ['v', 'vu', 'vue', 'vuet', 'vueti']) {
      filters.value = { ...filters.value, query }
    }
    await new Promise((r) => setTimeout(r, 60))

    // One request for the whole burst, and not even the immediate empty one:
    // its timer had not fired yet when the first keystroke cleared it. Five
    // keystrokes, one request.
    expect(net.order).toEqual(['vueti'])
  })

  it('still needs the guard, because debouncing does not order anything', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'a' })
    const search = mount(filters, net.run)
    await settle()

    // Two requests far enough apart to survive any debounce, still racing.
    filters.value = { ...filters.value, query: 'b' }
    await settle()

    net.get('b').resolve([project('b')])
    await settle()
    net.get('a').resolve([project('a')])
    await settle()

    expect(search.results.value.map((p) => p.name)).toEqual(['b'])
  })
})

describe('bookkeeping', () => {
  it('counts what is in flight and returns to zero', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    await settle()

    expect(search.inFlight.value).toBe(1)
    net.get('vue').resolve([])
    await settle()
    expect(search.inFlight.value).toBe(0)
  })

  it('stops work when the scope is disposed', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const scope = effectScope()
    const search = scope.run(() => useSearch({ filters, run: net.run, debounceMs: 0 }))!
    await settle()

    const call = net.get('vue')
    scope.stop()

    expect(call.signal.aborted).toBe(true)
    // and a later change does not start anything new
    filters.value = { ...filters.value, query: 'nuxt' }
    await settle()
    expect(net.order).toEqual(['vue'])
    expect(search.results.value).toEqual([])
  })

  it('searches again when a filter other than the query changes', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    mount(filters, net.run)
    await settle()
    net.get('vue').resolve([])
    await settle()

    filters.value = { ...filters.value, minStars: 500 }
    await settle()

    expect(net.order).toEqual(['vue', 'vue'])
  })

  it('does not report an error that was never thrown', async () => {
    const net = controllable()
    const filters = ref<Filters>({ ...DEFAULT_FILTERS, query: 'vue' })
    const search = mount(filters, net.run)
    await settle()
    net.get('vue').reject(new Error('rate limited'))
    await settle()

    expect(search.lastError.value).toBe('rate limited')

    filters.value = { ...filters.value, query: 'nuxt' }
    await settle()
    net.get('nuxt').resolve([project('nuxt')])
    await settle()

    expect(search.lastError.value).toBeNull()
  })
})

describe('vi sanity', () => {
  it('uses real timers', () => {
    expect(vi.isFakeTimers()).toBe(false)
  })
})
