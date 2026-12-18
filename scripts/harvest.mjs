#!/usr/bin/env node
/**
 * Build the index that lastword searches.
 *
 * GitHub's search API caps any one query at 1000 results and allows 30 search
 * requests a minute, so a single "topic:vue" query cannot reach past the most
 * popular thousand repositories. This slices the same queries by star range,
 * which moves the window rather than paging past the cap, and merges the
 * results.
 *
 * Run with:  node scripts/harvest.mjs
 * Needs:     gh auth login   (it shells out to `gh api`)
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../public/projects.json')

const QUERIES = [
  'language:Vue',
  'topic:vue',
  'topic:vuejs',
  'topic:vue3',
  'topic:nuxt',
  'topic:nuxtjs',
  'topic:vue-component',
  'topic:vue-components',
  'topic:pinia',
  'topic:vitepress',
  'topic:quasar',
  'topic:vuetify',
  'topic:vue-router',
  'topic:vite',
]

// Moving the window instead of paging past the 1000 result cap.
const BANDS = [
  '>=10000',
  '5000..9999',
  '2500..4999',
  '1200..2499',
  '600..1199',
  '300..599',
  '150..299',
]

/** Signals that a repository really is part of the Vue world. */
const VUE_TOPICS = new Set([
  'vue',
  'vuejs',
  'vue3',
  'vue2',
  'vue-component',
  'vue-components',
  'vuex',
  'pinia',
  'nuxt',
  'nuxtjs',
  'nuxt3',
  'vuetify',
  'quasar',
  'vitepress',
  'vue-router',
  'vue-cli',
  'vueuse',
  'element-plus',
  'naive-ui',
])

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function search(q, page) {
  const args = [
    'api',
    '-X',
    'GET',
    'search/repositories',
    '--field',
    `q=${q}`,
    '--field',
    'sort=stars',
    '--field',
    'order=desc',
    '--field',
    'per_page=100',
    '--field',
    `page=${page}`,
  ]
  const { stdout } = await run('gh', args, { maxBuffer: 64 * 1024 * 1024 })
  return JSON.parse(stdout)
}

function isVue(repo) {
  if (repo.language === 'Vue') return true
  return (repo.topics ?? []).some((t) => VUE_TOPICS.has(t))
}

/**
 * Vue topics first, then the rest.
 *
 * This existed as a plain `.slice(0, 6)` and cost a quarter of the index its
 * Vue topic, nuxt/nuxt included, because GitHub returns topics alphabetically
 * and "vue" sorts near the end. Filtering on the full list and then keeping an
 * arbitrary six throws away the evidence for the decision you just made.
 */
function orderTopics(topics, limit = 6) {
  const vue = topics.filter((t) => VUE_TOPICS.has(t))
  const rest = topics.filter((t) => !VUE_TOPICS.has(t))
  return [...new Set([...vue, ...rest])].slice(0, limit)
}

function shape(repo) {
  return {
    id: repo.full_name,
    name: repo.name,
    owner: repo.owner?.login ?? '',
    description: (repo.description ?? '').slice(0, 170),
    stars: repo.stargazers_count ?? 0,
    topics: orderTopics(repo.topics ?? []),
    language: repo.language ?? null,
    license: repo.license?.spdx_id ?? null,
    pushedAt: repo.pushed_at ? repo.pushed_at.slice(0, 10) : null,
    ...(repo.archived ? { archived: true } : {}),
  }
}

const found = new Map()
let requests = 0

for (const base of QUERIES) {
  for (const band of BANDS) {
    const q = `${base} stars:${band}`
    for (let page = 1; page <= 3; page++) {
      try {
        const data = await search(q, page)
        requests += 1

        const items = data.items ?? []
        let kept = 0
        for (const repo of items) {
          if (!isVue(repo)) continue
          if (!found.has(repo.full_name)) {
            found.set(repo.full_name, shape(repo))
            kept += 1
          }
        }
        process.stdout.write(
          `${q.padEnd(34)} p${page}  +${String(kept).padStart(3)}  total ${found.size}\n`,
        )

        if (items.length < 100) break
      } catch (error) {
        process.stdout.write(`${q} p${page}  failed: ${String(error).slice(0, 90)}\n`)
        await sleep(4000)
        break
      }

      // 30 search requests a minute. Stay comfortably under it.
      await sleep(2300)
    }
  }
}

const projects = [...found.values()].sort((a, b) => b.stars - a.stars)

await mkdir(dirname(OUT), { recursive: true })
await writeFile(
  OUT,
  JSON.stringify(
    {
      harvestedAt: new Date().toISOString(),
      count: projects.length,
      projects,
    },
    null,
    0,
  ),
)

console.log(`\n${projects.length} projects from ${requests} requests -> ${OUT}`)
