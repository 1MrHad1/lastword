# Decisions

The code is small. The reasoning is the point.

---

## 1. A slow answer to an old question must never win

Search-as-you-type means several requests are in flight at once, and the network makes no
promise about the order they come back in.

Type `vue`, then `vuet`, then `vuetify`. Three requests. If the answer to `vue` takes 1.4
seconds and the answer to `vuetify` takes 200 milliseconds, the naive implementation ends with
`vue` on screen:

```js
watch(query, async (q) => {
  results.value = await fetchResults(q)   // whichever lands last wins
})
```

The page then shows a confident list of results for a question the person stopped asking two
keystrokes ago, with nothing on screen admitting it. On a fast connection you will never see
it. On a train you will see it constantly.

**Debouncing does not fix this.** Debouncing sends fewer requests; it does not order them. Two
requests 300ms apart still race when one takes 1.4s and the other takes 200ms. Debounce is a
cost control, and it gets mistaken for a correctness control roughly every time.

Two things fix it, and both are needed:

1. **A sequence number.** Every request is issued with one, and a response is applied only if
   nothing newer has been issued since. This is the part that actually guarantees correctness.
2. **An AbortController.** Cancelling the outgoing request stops work nobody wants. It is an
   optimisation, not the guarantee: abort is not instantaneous, and a response already sitting
   in the microtask queue still arrives.

Plenty of implementations ship only the second one and believe they are safe.

### The switch

`useSearch` has a `guard` flag. Off, it drops both halves: no sequencing and no cancellation,
exactly like the naive version. It exists so the bug can be watched rather than described, and
there is no version of shipping it set to false.

Turning it back on has to **re-sync**, not merely stop breaking. While it was off,
`newestApplied` kept moving with whatever landed last, so it can be ahead of what is on screen.
Flipping the switch re-runs the current filters so the box and the list agree again.

### The strip

Under the search box is a line that says which query the visible results answer. With the guard
on it always matches what you typed. With it off, it goes red and says so.

Most search interfaces simply assert that the results match the query. This one states the
claim explicitly so that when it stops being true you can see it, rather than having to notice
it. `honest` is one line: `answering === query`.

---

## 2. The test that proves the other test is worth having

`useSearch.spec.ts` asserts that a stale response is dropped. On its own, that test would pass
against an implementation that simply never had a race to begin with.

So there is a second test with the guard off, asserting the stale response **wins**, the box
and the list disagree, and `honest` is false. If that one ever stops behaving the way it
describes, the first one has stopped testing anything.

The fake network in those tests resolves exactly when the test says, in exactly the order the
test chooses. A race you cannot control is a race you cannot assert on.

---

## 3. The bug in my own test harness

Ten of the fifteen tests failed on the first run, all with the same symptom: only the very
first request ever fired.

The composable was fine. `settle()`, the test's "let everything run" helper, waited 1ms. Node
clamps `setTimeout(fn, 0)` to 1ms, so the wait timer was registered before the debounce timer
and fired first. The test was looking at the world one tick too early.

Which is, exactly, a slow answer to an old question. In the test suite for a project about slow
answers to old questions. The helper now waits 12ms and says why.

---

## 4. Time is an argument

Every function in `src/lib/search.ts` that cares what time it is takes `now: number`. Nothing
in there calls `Date.now()`. That is why "does a project abandoned three years ago rank below
an identical one pushed last month" is a plain function call rather than a mocked clock.

---

## 5. Every term has to hit something

Searching `vue table` must not return a project that is merely about Vue. In `score`, a term
that matches nothing returns zero for the whole project immediately.

The alternative, summing per-term scores and letting a strong match on one term carry a total
miss on another, is how a search box ends up returning everything for a two word query and
looking broken.

Popularity is `log10(stars)`, not stars. Stars span four orders of magnitude, so used raw the
same twenty repositories win every query regardless of what was typed. Flattened, popularity is
a tiebreak rather than the answer. A test asserts an exact name match on a 50 star project
beats a partial match on a 200,000 star one.

---

## 6. The data bug, which is the one I would want asked about

The harvester filtered repositories on their full topic list, then kept the first six topics to
keep the download small.

GitHub returns topics alphabetically. `vue` sorts near the end. So about a quarter of the index
was filtered in on evidence that was then thrown away, including **nuxt/nuxt**, which ended up
in a search index of Vue projects with no Vue topic on it. Filtering by topic `vue` would have
excluded Nuxt from a Vue search.

It was visible on screen the whole time: the top result for an empty query was a Chinese
programming books list showing topics `android, angular, books, free, ios`. I had looked at
that screen and read it as acceptable noise rather than as a symptom.

The fix is in two parts, which is the part worth noting. `scripts/repair-topics.mjs` refetches
the full topic list for every affected project over batched GraphQL. And `orderTopics` in the
harvester now sorts Vue topics first before truncating, so the signal can never be the thing
that gets cut.

The general version: **if you filter on data and then discard part of it, keep the part you
decided on.** Truncating after a decision destroys the evidence for the decision.

---

## 7. The index is fetched, not imported

Importing the JSON makes the bundler inline it as a JavaScript module, so 1.2MB of data goes
through the JS parser as object literals and ships inside the application chunk.

Fetching a static file means `JSON.parse`, which is considerably faster for data this shape,
and lets the index be cached and revalidated independently of application code that changes far
more often. The app shell is about 32KB gzipped and interactive before the index arrives.

The search is wired up before the download finishes. `createRunner` takes a function rather
than an array, so until the index lands the search simply finds nothing, and "not ready yet"
never leaks into the composable or any component.

---

## 8. Filters live in the URL

A search result you cannot send to somebody is half a feature, and a back button that throws
away what you typed is worse than no history at all.

Writes use `replaceState`, not `pushState`. One history entry per keystroke turns the back
button into a replay of your own typing. Only non-default values are serialised, so a plain
search stays a clean URL.

---

## 9. Things I did not build

- **No live GitHub search.** Unauthenticated search is 10 requests a minute, which a demo would
  exhaust in about four keystrokes. A token cannot go in a static site. So the index is baked,
  and the artificial latency in the lab panel stands in for the network. The race is real; the
  wire is not.
- **No virtual scrolling.** Results render 40 at a time with a button. Real windowing is worth
  it past a few thousand rows on screen, and this never gets there.
- **No fuzzy matching.** It is substring and exact matching, which is honest about what it does.
  Fuzzy matching without a relevance test suite is how a search box starts returning confident
  nonsense.
