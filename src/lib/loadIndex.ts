import type { Index } from './types'

/**
 * Fetch the index rather than import it.
 *
 * Importing the JSON makes the bundler inline it as a JavaScript module, so
 * 1.2MB of data goes through the JS parser as object literals and lands in the
 * build output. Fetching a static file means `JSON.parse`, which is
 * considerably faster for data this shape, and lets the file be cached and
 * revalidated on its own rather than riding along with application code that
 * changes far more often.
 */
export async function loadIndex(signal?: AbortSignal): Promise<Index> {
  const response = await fetch(`${import.meta.env.BASE_URL}projects.json`, { signal })
  if (!response.ok) {
    throw new Error(`Could not load the project index (${response.status}).`)
  }
  return (await response.json()) as Index
}
