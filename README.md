# lastword

A search over 3,919 real Vue projects, built in **Vue 3 with the Composition API and
TypeScript**.

The results always answer the last thing you typed. That sounds like the minimum a search box
could possibly do. It is the bug almost every search box has.

**Live: https://lastword-vue.netlify.app**

**[DECISIONS.md](./DECISIONS.md) is the file I would most want read.**

---

## The problem

Search-as-you-type means several requests are in flight at once, and the network makes no
promise about the order they come back in.

Type `vue`, then `vuet`, then `vuetify`. If the answer to `vue` takes 1.7 seconds and the
answer to `vuetify` takes 160 milliseconds, this is what you get:

```js
watch(query, async (q) => {
  results.value = await fetchResults(q)   // whichever lands last wins
})
```

The box says `vuetify`. The list is answering `vue`. Nothing on screen admits it. On a fast
connection you will never see this. On a train you will see it constantly.

**Debouncing does not fix it.** Debouncing sends fewer requests. It does not put them in order.

## Watch it happen

Open the live link, find **The lab** on the right, and:

1. **Turn the race guard off.**
2. **Click "Type vuetify for me".**

Six keystrokes, 230ms apart, against a fixed latency profile so it reproduces every run. The
strip under the search box turns red and says: *You typed "vuetify". These results answer
"vue".* The box and the list disagree, in public.

3. **Turn the guard back on.** The screen repairs itself rather than merely stopping breaking,
   which is a separate thing to get right and easy to miss.

Then type something yourself, with the guard on, at whatever latency you like. It cannot be
made to lie.

## What makes it correct

Two things, and both are needed:

- **A sequence number.** Every request is issued with one, and a response is applied only if
  nothing newer has been issued since. This is the part that guarantees correctness.
- **An AbortController.** Cancelling the outgoing request stops work nobody wants. It is an
  optimisation, not the guarantee: abort is not instantaneous, and a response already in the
  microtask queue still arrives.

Plenty of implementations ship only the second and believe they are covered.

The whole thing is one composable: [`src/composables/useSearch.ts`](src/composables/useSearch.ts).

## The strip

Under the search box is a line stating which query the visible results answer.

Most search interfaces assert that the results match the query. This one says the claim out
loud so that when it stops being true, you can see it rather than having to notice it. It is
one line: `answering === query`.

## Worth reading

| Path | Why |
| --- | --- |
| [`src/composables/useSearch.ts`](src/composables/useSearch.ts) | The guard. The reason the project exists. |
| [`src/composables/useSearch.spec.ts`](src/composables/useSearch.spec.ts) | Including a test that asserts the bug **happens** with the guard off, so the test above it cannot quietly stop testing anything. |
| [`src/lib/search.ts`](src/lib/search.ts) | Ranking as a pure function. Time is an argument; no `Date.now()` in there. |
| [`scripts/repair-topics.mjs`](scripts/repair-topics.mjs) | A data bug I shipped and then had to go back and fix. See DECISIONS section 6. |
| [`src/composables/useUrlFilters.ts`](src/composables/useUrlFilters.ts) | Filters live in the URL, with `replaceState` so the back button is not a replay of your typing. |

## The index

3,919 repositories harvested from the GitHub search API: 1,660 whose primary language is Vue,
the rest carrying Vue, Nuxt, Pinia, Vuetify, Quasar or VitePress topics. 384 are archived and
hidden unless you ask for them.

Stars, topics and dates are a snapshot of the harvest day, not live. Rebuild it with:

```bash
node scripts/harvest.mjs
```

The index is fetched as a static file rather than imported, so it is `JSON.parse` rather than
1.2MB of object literals through the JS parser, and it caches independently of the app. The
shell is about 31KB gzipped and interactive before the index lands.

## Running it

Node 22.18+ or 24.12+.

```bash
npm install
npm run dev
```

```bash
npm run test:unit    # 36 tests
```

```bash
npm run build
```

## Stack

Vue 3.5 with `<script setup>` throughout, TypeScript, Vite 8, Vitest 5. No router, no store, no
UI library, no CSS framework. The state that needed sharing was small enough that composables
were the honest answer.

## What this is not

A GitHub client. Unauthenticated search is 10 requests a minute, which a live demo would
exhaust in about four keystrokes, and a token cannot go in a static site. So the index is baked
and the lab panel supplies the latency. The race is real. The wire is not.

Built by Haseeb Ahmed Danish. The reasoning is in [DECISIONS.md](./DECISIONS.md).
