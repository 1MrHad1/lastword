<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  /** What is in the search box. */
  typed: string
  /** What the visible results actually answer. */
  answering: string
  honest: boolean
  inFlight: number
  dropped: number
  guard: boolean
}>()

/**
 * The proof, rendered.
 *
 * Every search interface claims the results match the query. This one says out
 * loud which query the list on screen is answering, so when it stops matching
 * you can see it rather than having to notice it.
 */
const label = computed(() => {
  if (props.answering === '') return 'everything'
  return `"${props.answering}"`
})
</script>

<template>
  <div class="strip" :class="{ 'strip--lying': !honest }" role="status" aria-live="polite">
    <span class="strip__state">
      <template v-if="honest">
        <i class="dot dot--ok" aria-hidden="true" />
        Showing results for {{ label }}
      </template>
      <template v-else>
        <i class="dot dot--bad" aria-hidden="true" />
        You typed <b>"{{ typed }}"</b>. These results answer {{ label }}.
      </template>
    </span>

    <span class="strip__stats mono">
      <span v-if="inFlight > 0" class="strip__stat">{{ inFlight }} in flight</span>
      <span v-if="guard && dropped > 0" class="strip__stat strip__stat--drop">
        {{ dropped }} stale {{ dropped === 1 ? 'answer' : 'answers' }} refused
      </span>
    </span>
  </div>
</template>

<style scoped>
.strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 9px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  font-size: 13px;
  color: var(--ink-2);
  transition:
    background var(--base) var(--ease),
    border-color var(--base) var(--ease),
    color var(--base) var(--ease);
}

.strip--lying {
  background: var(--danger-soft);
  border-color: color-mix(in srgb, var(--danger) 42%, transparent);
  color: var(--danger);
}

.strip__state {
  display: inline-flex;
  align-items: center;
  gap: 9px;
}

.strip b {
  color: inherit;
  font-weight: 620;
}

.dot {
  inline-size: 7px;
  block-size: 7px;
  border-radius: 50%;
  flex: none;
}

.dot--ok {
  background: var(--accent);
}

.dot--bad {
  background: var(--danger);
}

.strip__stats {
  display: inline-flex;
  gap: 14px;
  font-size: 12px;
  color: var(--ink-3);
}

.strip__stat--drop {
  color: var(--accent);
}
</style>
