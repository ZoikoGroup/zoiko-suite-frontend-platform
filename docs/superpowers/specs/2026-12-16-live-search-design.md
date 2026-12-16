# Live search across the console — design (16 Dec 2026)

## Intent

Every search box in the console shows results while the person types, without
hammering the services or making the page jump. Found during the Governance Log
walkthrough (step 4): every register searched only on Enter, and each search
took 0.6–1.3 s with no sign that anything was happening.

## Goals

- Results follow the typing: debounce 350 ms after the last keystroke.
- Throttle: during continuous typing, at most one search per second (max wait
  1000 ms), so a long query still shows progress.
- The newest query wins: an older answer never replaces a newer one.
- Enter searches at once; Esc clears; an empty box shows everything at once.
- The cursor stays in the box while results refresh; the URL stays the source
  of truth (bookmarkable), updated with `replace` so Back does not step through
  letters; a new query returns to page 1 and keeps the other filters.
- Feedback: a spinner in the box while loading, the register's rows dim
  slightly, and a polite screen-reader announcement of the result count (or
  "Results updated" where the toolbar has no count).
- IME composition (Hindi, Japanese input) searches only when composition ends.

## Non-goals / anti-goals

- No client-side re-fetching of registers: paging, filtering and permission
  checks stay on the server.
- More Filters text fields (owner, action type, rule basis) keep their Apply
  button: they apply together with the dates.
- Not a failure mode to accept: focus loss or a caret jump while typing; a
  request per keystroke; a history entry per letter.

## Approaches

1. **Shared live search box that drives the URL (chosen).** One client
   component replaces each register's search `<input>`; it builds the URL from
   its own GET form (so hidden fields and other filters carry over) and calls
   `router.replace` inside a transition. Works with every existing server page.
2. Rebuild registers to fetch rows in the browser: ~16 rewrites, paging and
   authorization move client-side. Rejected: cost and risk for the same result.
3. Filter only the rows on screen: wrong for paged registers (10 rows a page).
   Kept only for lists that already hold everything client-side.

## Design

- `lib/live-search.ts`: a pure timer (`createLiveTimer({ wait: 350, maxWait:
  1000 })` with `schedule`, `flush`, `cancel`, `pending`) and
  `liveSearchHref(form, name, value)` (form data → path?query, empty values and
  `page` dropped). Unit-tested with fake timers.
- `components/admin/console/LiveSearchInput.tsx`: the `<input type="search">`
  plus spinner and `role="status"` region. Keeps its own value; adopts a new
  URL value only when it differs from what it last sent (a Clear link, a KPI
  click), so the server's re-render never resets the typing. Callers drop their
  `key={query.q}` remounts; the Governance toolbar's form key leaves out `q`.
- Global CSS: while a box is pending, `main` tables' rows dim
  (`:has([data-live-search][data-pending])`).
- Swapped into every server-form search box: shared `RegisterToolbar` (11
  pages), Governance, Delegations, Exceptions, Actions, Tasks, Notifications,
  Obligations, Control Center, Policies, Roles & Access, Secrets, Tenants,
  Workflows, Legal, Purchase requests.
- Header global search (server action, min 2 characters): the same timer
  submits its form while typing.
- Client-side filters (HR workspace, HR action register, Payroll runs, Roles &
  Access permission picker): filter through `useDeferredValue`, so typing never
  stutters on long lists.
- No-JS fallback: the forms still submit on Enter.

## Left to the builder

Exact spinner placement per box (the native search clear button sits at the
right); which toolbars can pass a result count.
