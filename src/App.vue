<script setup lang="ts">
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import LabControls from '@/components/LabControls.vue'
import ProjectRow from '@/components/ProjectRow.vue'
import TruthStrip from '@/components/TruthStrip.vue'
import { createRunner, scriptLatencies, type RunnerStats } from '@/lib/runner'
import { topTopics } from '@/lib/search'
import { loadIndex } from '@/lib/loadIndex'
import type { Project, SortKey } from '@/lib/types'
import { useSearch } from '@/composables/useSearch'
import { useUrlFilters } from '@/composables/useUrlFilters'

const filters = useUrlFilters()

const projects = shallowRef<readonly Project[]>([])
const harvestedAt = ref<string | null>(null)
const loading = ref(true)
const stats = reactive<RunnerStats>({ lastMs: 0, total: 0 })

const search = useSearch({
  filters,
  run: createRunner(() => projects.value, stats),
})

const loadError = ref<string | null>(null)

/**
 * Roughly 390KB gzipped is a lot to put in front of first paint for a page
 * that is mostly an empty search box, so the index arrives after mount and the
 * shell is interactive immediately.
 */
onMounted(async () => {
  try {
    const data = await loadIndex()
    projects.value = data.projects
    harvestedAt.value = data.harvestedAt
    // Re-run now that there is something to search.
    filters.value = { ...filters.value }
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : 'Could not load the index.'
  } finally {
    loading.value = false
  }
})

const topics = computed(() => topTopics(projects.value, 18))

/** Rendered a page at a time. Nearly 4,000 rows at once is a jank machine. */
const PAGE = 40
const shown = ref(PAGE)
watch(search.results, () => {
  shown.value = PAGE
})

const visible = computed(() => search.results.value.slice(0, shown.value))
const more = computed(() => search.results.value.length - visible.value.length)

const now = Date.now()
const input = ref<HTMLInputElement | null>(null)
const typing = ref(false)

function setQuery(value: string): void {
  filters.value = { ...filters.value, query: value }
}

function setTopic(topic: string): void {
  filters.value = { ...filters.value, topic: filters.value.topic === topic ? null : topic }
}

/**
 * A scripted burst, so the race is reproducible without fast fingers.
 *
 * The gap between keystrokes has to be longer than the debounce or there is no
 * race to show: at 110ms against a 140ms debounce every keystroke reset the
 * timer and all six collapsed into a single request. 230ms is both a realistic
 * typing speed and far enough apart that each keystroke gets its own request.
 *
 * The latencies are fixed rather than random for this run, so a reviewer who
 * clicks once sees the thing the button promises.
 */
const DEMO_STEPS = ['v', 'vu', 'vue', 'vuet', 'vueti', 'vuetify']

async function demo(): Promise<void> {
  if (typing.value) return
  typing.value = true
  // Slow first, fast last: the ordinary shape of an out of order response.
  // One entry per request, and the demo makes DEMO_STEPS.length + 1 of them,
  // because clearing the box before typing is itself a search. Getting that
  // count wrong leaves the final request on a random latency, which is the one
  // that has to be fast for anything to be seen going wrong.
  scriptLatencies([1700, 1600, 1500, 1300, 1000, 700, 160])
  setQuery('')
  for (const step of DEMO_STEPS) {
    await new Promise((r) => setTimeout(r, 230))
    setQuery(step)
  }
  typing.value = false
  input.value?.focus()
}

const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'stars', label: 'Stars' },
  { value: 'recent', label: 'Recently pushed' },
]

function onSort(event: Event): void {
  filters.value = { ...filters.value, sort: (event.target as HTMLSelectElement).value as SortKey }
}

function onMinStars(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  filters.value = { ...filters.value, minStars: Math.max(0, Number.isFinite(value) ? value : 0) }
}

function onArchived(event: Event): void {
  filters.value = {
    ...filters.value,
    includeArchived: (event.target as HTMLInputElement).checked,
  }
}
</script>

<template>
  <a class="skip" href="#results">Skip to results</a>

  <header class="top">
    <div class="shell top__inner">
      <div>
        <h1 class="top__brand">lastword</h1>
        <p class="top__tag">
          Search {{ (projects.length || 3919).toLocaleString() }} Vue projects. The results
          always answer the last thing you typed, which is harder than it sounds.
        </p>
      </div>
      <a
        class="top__repo"
        href="https://github.com/1MrHad1/lastword"
        target="_blank"
        rel="noopener noreferrer"
        >Source</a
      >
    </div>
  </header>

  <main class="shell layout">
    <div class="main">
      <div class="search">
        <label class="sr-only" for="q">Search Vue projects</label>
        <input
          id="q"
          ref="input"
          class="search__input"
          type="search"
          autocomplete="off"
          spellcheck="false"
          placeholder="pinia, nuxt, table, charts..."
          :value="filters.query"
          @input="setQuery(($event.target as HTMLInputElement).value)"
        />
      </div>

      <TruthStrip
        :typed="filters.query"
        :answering="search.answering.value"
        :honest="search.honest.value"
        :in-flight="search.inFlight.value"
        :dropped="search.dropped.value"
        :guard="search.guard.value"
      />

      <div class="bar">
        <div class="bar__group">
          <label class="bar__label" for="sort">Sort</label>
          <select id="sort" class="bar__select" :value="filters.sort" @change="onSort">
            <option v-for="option in SORTS" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </div>

        <div class="bar__group">
          <label class="bar__label" for="stars">Min stars</label>
          <input
            id="stars"
            class="bar__number mono"
            type="number"
            min="0"
            step="100"
            :value="filters.minStars"
            @input="onMinStars"
          />
        </div>

        <label class="bar__check">
          <input type="checkbox" :checked="filters.includeArchived" @change="onArchived" />
          Include archived
        </label>
      </div>

      <ul v-if="topics.length" class="topics">
        <li v-for="topic in topics" :key="topic">
          <button
            type="button"
            class="topic"
            :class="{ 'topic--on': filters.topic === topic }"
            :aria-pressed="filters.topic === topic"
            @click="setTopic(topic)"
          >
            {{ topic }}
          </button>
        </li>
      </ul>

      <section id="results" class="results" aria-label="Results">
        <p v-if="loading" class="note">Downloading the index</p>

        <p v-else-if="loadError" class="note note--bad" role="alert">{{ loadError }}</p>

        <p v-else-if="search.lastError.value" class="note note--bad" role="alert">
          {{ search.lastError.value }}
        </p>

        <template v-else-if="search.results.value.length">
          <p class="count mono">
            {{ search.results.value.length.toLocaleString() }}
            {{ search.results.value.length === 1 ? 'project' : 'projects' }}
            <span v-if="stats.lastMs">&middot; answered in {{ stats.lastMs }}ms</span>
          </p>
          <ul class="list">
            <ProjectRow v-for="p in visible" :key="p.id" :project="p" :now="now" />
          </ul>
          <button v-if="more > 0" type="button" class="btn load" @click="shown += PAGE">
            Show {{ Math.min(PAGE, more) }} more
          </button>
        </template>

        <!--
          A pending search is not an empty result. Without this branch the
          first paint says "nothing matches" for a second and a half while the
          answer is still on its way, which is its own small lie.
        -->
        <p v-else-if="search.inFlight.value > 0" class="note">Searching</p>

        <p v-else class="note">
          Nothing matches &ldquo;{{ search.answering.value }}&rdquo;. Every word has to hit
          something, so two unrelated terms find nothing rather than everything.
        </p>
      </section>

      <p class="foot">
        Index harvested from the GitHub API<span v-if="harvestedAt" class="mono">
          on {{ harvestedAt.slice(0, 10) }}</span
        >. Stars, topics and dates are a snapshot of that day, not live.
      </p>
    </div>

    <div class="side">
      <LabControls
        :guard="search.guard.value"
        :typing="typing"
        @update:guard="search.setGuard"
        @demo="demo"
      />

    </div>
  </main>
</template>

<style scoped>
.skip {
  position: absolute;
  inset-block-start: -60px;
  inset-inline-start: 12px;
  z-index: 10;
  background: var(--surface);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  padding: 9px 15px;
  text-decoration: none;
  transition: inset-block-start var(--fast) var(--ease);
}

.skip:focus {
  inset-block-start: 12px;
}

.shell {
  max-inline-size: 1180px;
  margin-inline: auto;
  padding-inline: clamp(16px, 4vw, 32px);
}

.top {
  border-block-end: 1px solid var(--line);
  padding-block: 20px;
  margin-block-end: 26px;
}

.top__inner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}

.top__brand {
  font-size: 21px;
  letter-spacing: -0.04em;
}

.top__brand::after {
  content: '.';
  color: var(--accent);
}

.top__tag {
  margin-block-start: 3px;
  font-size: 13.5px;
  color: var(--ink-3);
  max-inline-size: 60ch;
}

.top__repo {
  flex: none;
  font-size: 13px;
  color: var(--ink-3);
  text-decoration: none;
  border-block-end: 1px solid var(--line-2);
}

.top__repo:hover {
  color: var(--ink);
}

.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 26px;
  align-items: start;
  padding-block-end: 80px;
}

.main {
  display: grid;
  gap: 12px;
}

.search__input {
  inline-size: 100%;
  padding: 15px 18px;
  font-size: 17px;
  border: 1px solid var(--line-2);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--ink);
}

.search__input::placeholder {
  color: var(--ink-3);
}

.search__input:focus {
  border-color: var(--accent);
  outline: none;
}

.bar {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
  font-size: 13px;
}

.bar__group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.bar__label {
  color: var(--ink-3);
}

.bar__select,
.bar__number {
  background: var(--surface);
  border: 1px solid var(--line-2);
  border-radius: 7px;
  padding: 5px 9px;
  font-size: 13px;
}

.bar__number {
  inline-size: 92px;
}

.bar__check {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--ink-2);
  cursor: pointer;
}

.bar__check input {
  accent-color: var(--accent);
}

.topics {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
}

.topic {
  font-family: var(--mono);
  font-size: 11.5px;
  padding: 3px 9px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--ink-3);
  cursor: pointer;
  transition:
    color var(--fast) var(--ease),
    border-color var(--fast) var(--ease);
}

.topic:hover {
  color: var(--ink);
  border-color: var(--line-2);
}

.topic--on {
  background: var(--accent-soft);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  color: var(--accent);
}

.results {
  margin-block-start: 6px;
}

.count {
  font-size: 12px;
  color: var(--ink-3);
  margin-block-end: 8px;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  overflow: hidden;
}

.load {
  margin-block-start: 14px;
  inline-size: 100%;
}

.note {
  padding-block: 34px;
  color: var(--ink-3);
  font-size: 14px;
  max-inline-size: 60ch;
}

.note--bad {
  color: var(--danger);
}

.side {
  position: sticky;
  inset-block-start: 20px;
  display: grid;
  gap: 14px;
}

.foot {
  margin-block-start: 22px;
  font-size: 11.5px;
  color: var(--ink-3);
  line-height: 1.6;
}

@media (max-width: 920px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .side {
    position: static;
    order: -1;
  }
}
</style>
