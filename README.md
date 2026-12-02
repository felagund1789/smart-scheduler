# Smart Scheduler

A browser-only staff scheduler built with Next.js and the HiGHS mixed-integer solver (WebAssembly). No account or server-side database is needed.

## Interface

The desktop layout uses a left sidebar for management pages, schedule history, and backup actions. On smaller screens the menu opens as a full-screen drawer. Forms and tables adapt to the available space; the schedule calendar scrolls horizontally when needed.

Choose English or Greek using the language selector in the sidebar or mobile menu. The preference is saved on this device, separately from backups. Localization is complete for both languages. To add a language, copy `lib/i18n/en.ts` to a new file typed as `Record<MessageKey, string>`, register it in `lib/i18n/messages.ts`, and add it to the selector in `app/navigation.tsx`.

Choose Ocean blue, Forest, Plum, or Terracotta from the color palette picker in the sidebar or mobile menu. The selection is saved on this device, separately from backups. Ocean blue is the default.

**Desktop schedule** (before the latest calendar styling)

![Desktop schedule page with sidebar navigation](docs/screenshots/desktop.png)

**Mobile navigation**

<img src="docs/screenshots/mobile-navigation.png" alt="Full-screen mobile navigation menu" width="390">

## Technical design

- **Frontend:** Next.js App Router, React, TypeScript, Chakra UI, and Emotion. The site is statically exported; interactive screens run in the browser.
- **Scheduling:** `lib/scheduler.ts` builds the mixed-integer model and validates schedules. `public/solver-worker.js` runs HiGHS WebAssembly in a Web Worker, keeping the solver off the UI thread. If the model is infeasible, the worker solves a relaxed model to report one minimum shortfall.
- **Persistence:** `app/scheduler-app.tsx` stores the versioned configuration and schedule snapshots in browser local storage. `lib/storage.ts` uses Zod and scheduling checks to validate stored data and JSON backups before loading them.
- **UI:** Route pages in `app/` render the scheduler shell; `app/navigation.tsx`, `app/management.tsx`, and `app/schedule-calendar.tsx` implement navigation, configuration forms, and the calendar. Default theme tokens are defined in `app/provider.tsx`; alternative palettes and layout styles are in `app/globals.css`.

## Run and deploy

Use Node.js 20.9 or newer:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. `npm run build` produces a static site in `out/`, suitable for Vercel or another static host. Development and production builds use Webpack to avoid Chakra UI hydration mismatches with Turbopack. Install dependencies before building: the `postinstall` script copies the solver's JavaScript and WebAssembly files into `public/solver/`. Run `npm test` and `npm run lint` to check the project.

Use the sidebar to manage qualifications, shifts, positions, and employees, generate or edit schedules, and export or restore backups. On mobile, open the navigation using the menu button. The Schedule page opens to the current local month; use the arrows to browse saved schedules or an empty calendar. Generate or regenerate schedules for the current or a future month; past months are viewable but cannot be generated. On each management page, use Add new or the row's edit and delete icons; changes in a form are saved only when you select Save. For employees and positions, pick qualifications and unavailable shifts from a dropdown and remove them by selecting their tags; for positions, toggle the weekdays of each shift. The copy icon opens a new form prefilled from the row and named "<name> (copy)"; rename it if needed, then Save. Renaming a qualification updates its references in the current configuration. Deleting a qualification or shift removes its references from the current configuration, but saved schedules remain unchanged.

## Scheduling rules

Define qualifications, 8-hour shift types, employees, and positions. For each employee, select qualifications and shift types they cannot work. For each position, select its required shift types and weekdays. Every selected shift requires one employee; a position with selected qualifications can be filled by anyone with **any one** of those qualifications. An empty qualification list means anyone is eligible.

Generation covers the complete Monday–Sunday weeks intersecting the selected month. Each employee must work exactly five shifts per week, at most one per calendar day. Shifts touching or overlapping (such as a night shift immediately followed by a morning shift) are prohibited. After finding a valid schedule, the solver attempts to keep employees on the same position/shift combination throughout each week, preferring continuity on consecutive days when weekly consistency is tied. It does this by rearranging each day's existing workers without changing their days off, so the result is not necessarily the globally most consistent schedule. No additional rest interval, overtime, leave, individual preferences, fairness, or cook-first substitution rule is modeled.

Shift times use a fixed 24-hour wall clock; daylight-saving transitions are not accounted for. Check local labor and qualification requirements before using a schedule.

If there is no feasible solution, the app minimizes the sum of uncovered shifts and deviations from five weekly shifts, while retaining eligibility, daily and rest constraints. The result is one possible minimum combined relaxation, not necessarily the only explanation or a unique set of conflicting rules. A solver timeout is reported separately and does not prove infeasibility.

Saved schedules are displayed as Monday-first calendars, including the shaded adjacent days in full weeks. Each day groups its shift selectors into position columns. Scroll horizontally when needed to see the full calendar.

For a saved month, select All employees or an employee from that schedule's snapshot and choose Print schedule. The landscape printout shows a Monday-first calendar, including adjacent days in full weeks, with shift start times in a legend. It includes any unsaved edits and labels them as such.

Saved schedules are independent snapshots. **Overlapping weeks in different months are not synchronized, and shifts outside a generated range are not checked.** Review neighboring schedules together before using them operationally. Configuration changes do not alter previously saved schedules. Edits are staged so swaps can be made together; saving is blocked until every rule is satisfied again.

## Data and privacy

Configuration and schedule history are stored in the browser's local storage, on that device and origin. They do not automatically sync between browsers or devices and can be lost when browser data is cleared. Export a JSON backup regularly, and use Restore to replace all local data from a backup. Backups contain employee details; store them securely. The solver runs in a Web Worker on the device.
