# Live Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every console search box shows results while the person types (debounce 350 ms, throttle 1 s), keeping focus, URL state and server-side paging.

**Architecture:** A pure timer + URL builder in `lib/live-search.ts`; one client `LiveSearchInput` that replaces the search `<input>` inside each register's existing GET form and drives `router.replace` in a transition. Client-side lists keep instant filtering through `useDeferredValue`; the header search submits its server action through the same timer.

**Tech Stack:** Next 16 (app router, `next/form`), React 19.2, vitest 4 (jsdom), Playwright (Chrome) for the live check.

**Spec:** `docs/superpowers/specs/2026-12-16-live-search-design.md`

## Global Constraints

- Debounce `wait = 350` ms; throttle `maxWait = 1000` ms.
- URL updates use `router.replace(href, { scroll: false })`, never `push`.
- A live query drops `page` and empty params; every other form field is kept.
- Enter = search now; Escape = clear and search now; empty value = search now.
- No commits: the user commits and pushes only when they ask.
- vitest runs from PowerShell in `D:\zoikocomp\zoiko-suite-frontend-platform` (`node node_modules/vitest/vitest.mjs run <file>`).

## Review Focus

- Typing while the previous search is still loading: the box keeps every character and the caret (no remount by `key={query.q}` or a form key that includes `q`).
- A KPI click / Clear link changes `q` from outside: the box shows the new URL value.
- IME composition: no search until `compositionend`.
- Leading/trailing spaces only (`"  "`): treated as empty, searches at once, URL has no `q`.
- The register's own filters (selects, hidden `tab`, `days`, `size`) survive a live search.

Tests for each are in Tasks 1–2.

---

### Task 1: Timer and URL builder

**Files:**
- Create: `lib/live-search.ts`
- Test: `lib/live-search.test.ts`

**Interfaces:**
- Produces: `createLiveTimer(opts: { wait: number; maxWait: number }, run: (value: string) => void): { schedule(value: string): void; flush(): void; cancel(): void; pending(): boolean }`; `LIVE_WAIT_MS = 350`; `LIVE_MAX_WAIT_MS = 1000`; `liveSearchHref(form: HTMLFormElement, name: string, value: string, pathname: string): string`.

- [ ] **Step 1: Write failing tests** (vi.useFakeTimers):
  - `debounces`: schedule("v"), schedule("ve") at +100 → run not called at +349 after the last, called once with "ve" at +350.
  - `throttles continuous typing`: schedule every 100 ms for 2500 ms → run called at ~1000 and ~2000 (maxWait) and once 350 ms after the last; never more than once per 1000 ms window during the burst.
  - `flush runs now and clears`: schedule("x"); flush() → run("x") once; advancing timers adds no call.
  - `cancel drops it`: schedule; cancel; advance 2000 → no call; pending() false.
  - `liveSearchHref keeps filters, drops page and empties`: form with hidden `tab=replays`, `days=7`, `page=3`, select `status=APPROVED`, empty `domain`, input `q` → `liveSearchHref(form,"q","  vendor ", "/admin/governance") === "/admin/governance?tab=replays&days=7&status=APPROVED&q=vendor"`; value `"  "` → no `q`; no params → bare pathname.
- [ ] **Step 2: Run** — expect FAIL (module missing).
- [ ] **Step 3: Implement.** Debounce with maxWait (lodash semantics, trailing edge only): track `firstAt` of the unflushed burst; each schedule resets the wait timer to `min(wait, maxWait - (now - firstAt))`. Href: iterate `new FormData(form)`, skip `File`, skip `page`, skip the search field itself (set it last from the trimmed value), skip empty strings; path = `form.getAttribute("action") || pathname`.
- [ ] **Step 4: Run** — PASS.

### Task 2: `LiveSearchInput` + row dimming

**Files:**
- Create: `components/admin/console/LiveSearchInput.tsx`
- Test: `components/admin/console/LiveSearchInput.test.tsx`
- Modify: `app/globals.css` (dim rule)

**Interfaces:**
- Consumes: Task 1.
- Produces: `LiveSearchInput(props: InputHTMLAttributes<HTMLInputElement> & { name: string; value?: never; defaultValue: string; announce?: string })` — renders `<input type="search" data-live-search data-pending?>`, a `Loader2` spinner (absolute, right side, only while pending) and `<span role="status" aria-live="polite" className="sr-only">` that says `announce ?? "Results updated"` after the first live search settles. Parent must be `position: relative`.

- [ ] **Step 1: Failing tests** (mock `next/navigation`: `useRouter` → `{ replace: vi.fn() }`, `usePathname` → "/admin/x"; fake timers; render inside `<form action="/admin/x"><input type="hidden" name="tab" value="a"/>…</form>`):
  - typing "abc" → after 350 ms `replace("/admin/x?tab=a&q=abc", { scroll: false })` once.
  - Enter → replace immediately, default prevented (no form submit).
  - Escape on "abc" → value "", replace("/admin/x?tab=a") immediately.
  - rerender with `defaultValue="abc"` (what it sent) while the box holds "abcd" → box keeps "abcd"; rerender with `defaultValue="zzz"` → box shows "zzz".
  - compositionstart, type, (no replace after 2000 ms), compositionend → replace after 350 ms.
  - unmount with a pending search → no replace afterwards.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** with `useTransition` around `router.replace`; `lastSent` ref (initialised to `defaultValue`); sync effect on `defaultValue` only when it differs from `lastSent`; timer from `createLiveTimer` in a ref, cancelled on unmount. Global CSS: `main:has(input[data-live-search][data-pending]) table tbody { opacity: .55; transition: opacity .15s }`.
- [ ] **Step 4: Run** — PASS.

### Task 3: Shared toolbar + Governance

**Files:** Modify `components/admin/console/Register.tsx` (`RegisterToolbar`: search → `LiveSearchInput`, new optional `search.announce`), `components/admin/governance/console/register.tsx` (search → `LiveSearchInput` with `announce`; `formKey` built without `q`), `app/admin/governance/page.tsx` (pass `total` to `DecisionToolbar` → `announce = "<n> decisions found"`).

- [ ] Swap; `npx tsc --noEmit -p .` clean for these files; existing governance unit tests pass.

### Task 4: Every other server-form search box

**Files (search input → `LiveSearchInput`, remove `key={query.q}` on the input):** delegations, my-work exceptions/actions/tasks, notifications inbox, obligations, platform control-center views, policies, roles-access register, secrets, tenants, workflow registers; legal and purchase-requests workspace Registers (plain `<form method="get">`, fine).

- [ ] Swap each; check that each input's wrapper is `relative` (add it where missing). If a form's own `key` includes `q`, drop `q` from it.
- [ ] `npx tsc --noEmit -p .` clean.

### Task 5: Header global search

**Files:** Modify `components/admin/layout/GlobalSearch.tsx`.

- [ ] On change: if trimmed length ≥ 2 and a scope is set, `schedule()` a `form.requestSubmit()` (timer from Task 1); Enter keeps its native submit and cancels the timer; under 2 characters cancels.

### Task 6: Client-side lists

**Files:** `components/admin/hr/HrWorkspace.tsx`, `components/admin/hr/HrActionRegister.tsx`, `components/admin/payroll/PayrollConsole.tsx` (runs search), `components/admin/roles-access/console/actions-client.tsx`.

- [ ] Filter on `useDeferredValue(q)` instead of `q`; the input stays bound to `q`.

### Task 7: Verify

- [ ] vitest: `lib/live-search.test.ts`, `components/admin/console/LiveSearchInput.test.tsx`, governance tests — all pass.
- [ ] `npx tsc --noEmit -p .` and `npx eslint` on changed files — clean.
- [ ] Live (Playwright, admin@, dev server :3000): Governance — type `vendor` with 80 ms gaps, no Enter → URL `q=vendor`, "Showing 1–6 of 6", input still focused with value `vendor`; count server renders during a 3 s fast-typing burst ≤ 4; clear with Escape → 27 rows; KPI click resets the box. Spot-check 3 other registers (Policies, Workflows, Tenants) type → filtered without Enter.
