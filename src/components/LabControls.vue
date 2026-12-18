<script setup lang="ts">
import { ref } from 'vue'
import { network } from '@/lib/runner'

const props = defineProps<{ guard: boolean; typing: boolean }>()
const emit = defineEmits<{
  'update:guard': [on: boolean]
  demo: []
}>()

/**
 * Open on desktop, collapsed on a phone.
 *
 * On a narrow screen this panel sits above the search box, and expanded it
 * filled the entire first screen: the primary action was below the fold behind
 * an explanation of a bug. Collapsed it is one thin bar, still visible, still
 * one tap away.
 */
const open = ref(
  typeof matchMedia === 'function' ? matchMedia('(min-width: 920px)').matches : true,
)
</script>

<template>
  <aside class="lab">
    <button
      type="button"
      class="lab__toggle"
      :aria-expanded="open"
      aria-controls="lab-panel"
      @click="open = !open"
    >
      <span class="lab__title">The lab</span>
      <span class="lab__chev" :class="{ 'lab__chev--open': open }" aria-hidden="true">&#8963;</span>
    </button>

    <div v-show="open" id="lab-panel" class="lab__panel">
      <p class="lab__intro">
        The index is local, so a real search here takes under a millisecond. These controls put
        the network back in, because out of order responses are the whole point and you cannot
        see them at zero latency.
      </p>

      <!--
        The switch. Off is the naive implementation: no sequence check, no
        cancellation, last response to land wins. It exists so the bug can be
        watched rather than described.
      -->
      <div class="guard" :class="{ 'guard--off': !guard }">
        <label class="guard__row">
          <input
            type="checkbox"
            :checked="guard"
            @change="emit('update:guard', ($event.target as HTMLInputElement).checked)"
          />
          <span>
            <span class="guard__label">Race guard</span>
            <span class="guard__state mono">{{ guard ? 'on' : 'off' }}</span>
          </span>
        </label>
        <p class="guard__note">
          <template v-if="guard">
            Each request carries a sequence number, and a response is applied only if nothing
            newer has been asked since. The previous request is also cancelled.
          </template>
          <template v-else>
            No sequencing and no cancellation. Whichever response lands last wins, however old
            the question it answers. Type fast and watch the strip above go red.
          </template>
        </p>
      </div>

      <button type="button" class="btn demo" :disabled="props.typing" @click="emit('demo')">
        {{ props.typing ? 'Typing...' : 'Type "vuetify" for me' }}
      </button>
      <p class="lab__hint">
        Six keystrokes, 230ms apart, against a fixed latency profile: the first request takes
        1.7s and the last takes 160ms. Fixed rather than random so it reproduces every run.
        Type it yourself for the random version.
      </p>

      <div class="field">
        <label class="field__label" for="lat-max">
          Slowest response
          <output class="mono" for="lat-max">{{ network.maxMs }}ms</output>
        </label>
        <input
          id="lat-max"
          type="range"
          min="200"
          max="3000"
          step="100"
          :value="network.maxMs"
          @input="network.maxMs = Number(($event.target as HTMLInputElement).value)"
        />
        <p class="field__hint mono">
          every request takes {{ network.minMs }} to {{ network.maxMs }}ms, chosen at random
        </p>
      </div>

      <div class="field">
        <label class="field__label" for="fail">
          Failure rate
          <output class="mono" for="fail">{{ Math.round(network.failureRate * 100) }}%</output>
        </label>
        <input
          id="fail"
          type="range"
          min="0"
          max="100"
          step="5"
          :value="Math.round(network.failureRate * 100)"
          @input="network.failureRate = Number(($event.target as HTMLInputElement).value) / 100"
        />
      </div>
    </div>
  </aside>
</template>

<style scoped>
.lab {
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  overflow: hidden;
}

.lab__toggle {
  inline-size: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 13px 16px;
  background: none;
  border: 0;
  cursor: pointer;
  text-align: start;
}

.lab__title {
  font-size: 12px;
  font-weight: 620;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--ink-3);
}

.lab__chev {
  color: var(--ink-3);
  transition: transform var(--base) var(--ease);
}

.lab__chev--open {
  transform: rotate(180deg);
}

.lab__panel {
  padding: 0 16px 18px;
  display: grid;
  gap: 16px;
}

.lab__intro {
  font-size: 12.5px;
  color: var(--ink-3);
  line-height: 1.6;
}

.guard {
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  padding: 12px;
  background: var(--surface-2);
  transition:
    border-color var(--base) var(--ease),
    background var(--base) var(--ease);
}

.guard--off {
  border-color: color-mix(in srgb, var(--danger) 45%, transparent);
  background: var(--danger-soft);
}

.guard__row {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.guard__row input {
  inline-size: 16px;
  block-size: 16px;
  accent-color: var(--accent);
  cursor: pointer;
}

.guard__label {
  font-size: 13.5px;
  font-weight: 580;
}

.guard__state {
  font-size: 11.5px;
  margin-inline-start: 8px;
  padding: 1px 7px;
  border-radius: 5px;
  background: var(--accent-soft);
  color: var(--accent);
}

.guard--off .guard__state {
  background: color-mix(in srgb, var(--danger) 20%, transparent);
  color: var(--danger);
}

.guard__note {
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--ink-2);
  line-height: 1.55;
}

.demo {
  inline-size: 100%;
}

.lab__hint {
  font-size: 12px;
  color: var(--ink-3);
  margin-top: -10px;
}

.field__label {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
  font-weight: 560;
  margin-bottom: 6px;
}

.field__hint {
  font-size: 11px;
  color: var(--ink-3);
  margin-top: 5px;
}

input[type='range'] {
  inline-size: 100%;
  accent-color: var(--accent);
}
</style>
