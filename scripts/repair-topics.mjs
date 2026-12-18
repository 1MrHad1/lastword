#!/usr/bin/env node
/**
 * Repair the index's topics.
 *
 * The first harvest filtered on the full topic list and then kept only the
 * first six topics for size. GitHub returns topics alphabetically, so "vue"
 * sorts near the end and got cut from about a quarter of the index, including
 * nuxt/nuxt. The filter had been right; the evidence for it was thrown away
 * afterwards.
 *
 * This refetches the full topic list for every project with no visible Vue
 * signal and keeps the Vue topics first, so a topic filter can never miss a
 * project that genuinely carries that topic.
 *
 * Batched over GraphQL aliases: 100 repositories a request rather than one.
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const FILE = resolve(HERE, '../public/projects.json')

/** Topics that mean "this belongs in a search for Vue projects". */
export const VUE_TOPICS = [
  'vue',
  'vuejs',
  'vue3',
  'vue2',
  'vuejs3',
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
  'element-ui',
  'naive-ui',
  'vue-admin',
  'vue3-admin',
]

const VUE = new Set(VUE_TOPICS)

/** Vue topics first, then the rest, capped. The signal always survives. */
function orderTopics(topics, limit = 6) {
  const vue = topics.filter((t) => VUE.has(t))
  const rest = topics.filter((t) => !VUE.has(t))
  return [...new Set([...vue, ...rest])].slice(0, limit)
}

function hasSignal(project) {
  return project.language === 'Vue' || project.topics.some((t) => VUE.has(t))
}

async function fetchTopics(batch) {
  const fields = batch
    .map(({ owner, name }, i) => {
      const o = JSON.stringify(owner)
      const n = JSON.stringify(name)
      return `a${i}: repository(owner: ${o}, name: ${n}) { repositoryTopics(first: 25) { nodes { topic { name } } } }`
    })
    .join('\n')

  const query = `query {\n${fields}\n}`
  const { stdout } = await run('gh', ['api', 'graphql', '-f', `query=${query}`], {
    maxBuffer: 64 * 1024 * 1024,
  })

  const data = JSON.parse(stdout).data ?? {}
  const out = new Map()
  batch.forEach(({ id }, i) => {
    const node = data[`a${i}`]
    if (!node) return
    out.set(
      id,
      (node.repositoryTopics?.nodes ?? []).map((n) => n.topic.name).filter(Boolean),
    )
  })
  return out
}

const index = JSON.parse(await readFile(FILE, 'utf8'))
const needsWork = index.projects.filter((p) => !hasSignal(p))

console.log(`${index.projects.length} projects, ${needsWork.length} with no visible Vue signal`)

const fetched = new Map()
for (let i = 0; i < needsWork.length; i += 100) {
  const slice = needsWork.slice(i, i + 100).map((p) => {
    const [owner, name] = p.id.split('/')
    return { id: p.id, owner, name }
  })

  try {
    const got = await fetchTopics(slice)
    for (const [id, topics] of got) fetched.set(id, topics)
    console.log(`  batch ${i / 100 + 1}: ${got.size} repositories`)
  } catch (error) {
    console.log(`  batch ${i / 100 + 1} failed: ${String(error).slice(0, 110)}`)
  }
}

let repaired = 0
let dropped = 0

const projects = index.projects
  .map((project) => {
    const full = fetched.get(project.id)
    if (!full) return project
    const topics = orderTopics(full)
    if (topics.some((t) => VUE.has(t))) repaired += 1
    return { ...project, topics }
  })
  .filter((project) => {
    // Anything still without a signal was a false positive in the first pass.
    if (hasSignal(project)) return true
    dropped += 1
    return false
  })

await writeFile(
  FILE,
  JSON.stringify({ harvestedAt: index.harvestedAt, count: projects.length, projects }),
)

console.log(`\nrepaired ${repaired}, dropped ${dropped}, kept ${projects.length}`)
