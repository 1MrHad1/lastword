<script setup lang="ts">
import { computed } from 'vue'
import type { Project } from '@/lib/types'

const props = defineProps<{ project: Project; now: number }>()

const stars = computed(() => {
  const n = props.project.stars
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k`
  return String(n)
})

const pushed = computed(() => {
  if (!props.project.pushedAt) return null
  const days = (props.now - Date.parse(props.project.pushedAt)) / 86_400_000
  if (days < 1) return 'today'
  if (days < 30) return `${Math.round(days)}d ago`
  if (days < 365) return `${Math.round(days / 30.44)}mo ago`
  const years = days / 365.25
  return `${years.toFixed(years < 10 ? 1 : 0)}y ago`
})

const abandoned = computed(
  () => !!props.project.pushedAt && props.now - Date.parse(props.project.pushedAt) > 730 * 86_400_000,
)
</script>

<template>
  <li class="row">
    <a
      class="row__link"
      :href="`https://github.com/${project.id}`"
      target="_blank"
      rel="noopener noreferrer"
    >
      <div class="row__main">
        <h3 class="row__name">
          <span class="row__owner">{{ project.owner }}/</span>{{ project.name }}
          <span v-if="project.archived" class="tag tag--warn">archived</span>
        </h3>

        <p v-if="project.description" class="row__desc">{{ project.description }}</p>
        <p v-else class="row__desc row__desc--none">No description.</p>

        <ul class="row__topics">
          <li v-for="topic in project.topics.slice(0, 5)" :key="topic" class="tag">{{ topic }}</li>
        </ul>
      </div>

      <div class="row__meta mono">
        <span class="row__stars">{{ stars }}</span>
        <span v-if="pushed" class="row__pushed" :class="{ 'row__pushed--old': abandoned }">
          {{ pushed }}
        </span>
        <span v-if="project.license" class="row__license">{{ project.license }}</span>
      </div>
    </a>
  </li>
</template>

<style scoped>
.row + .row {
  border-top: 1px solid var(--line);
}

.row__link {
  display: flex;
  align-items: flex-start;
  gap: 18px;
  padding: 15px 16px;
  text-decoration: none;
  color: inherit;
  transition: background var(--fast) var(--ease);
}

.row__link:hover {
  background: var(--surface-2);
}

.row__main {
  flex: 1;
  min-width: 0;
}

.row__name {
  font-size: 14.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.row__owner {
  color: var(--ink-3);
  font-weight: 450;
}

.row__desc {
  margin-top: 3px;
  font-size: 13.5px;
  color: var(--ink-2);
  max-width: 78ch;
  /* Two lines, then stop. Ragged card heights are harder to scan. */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.row__desc--none {
  color: var(--ink-3);
  font-style: italic;
}

.row__topics {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 8px 0 0;
  padding: 0;
}

.tag {
  font-size: 11px;
  font-family: var(--mono);
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--ink-3);
}

.tag--warn {
  color: var(--warn);
  background: var(--warn-soft);
  border-color: color-mix(in srgb, var(--warn) 30%, transparent);
}

.row__meta {
  flex: none;
  text-align: right;
  font-size: 12px;
  color: var(--ink-3);
  display: grid;
  gap: 2px;
}

.row__stars {
  font-size: 14px;
  font-weight: 560;
  color: var(--ink);
}

.row__stars::before {
  content: '★ ';
  color: var(--warn);
}

.row__pushed--old {
  color: var(--warn);
}

@media (max-width: 620px) {
  .row__link {
    flex-direction: column;
    gap: 10px;
  }

  .row__meta {
    text-align: left;
    display: flex;
    gap: 12px;
  }
}
</style>
