# Smart Scheduler

A browser-only staff scheduler built with Next.js and the HiGHS mixed-integer solver (WebAssembly). No account or server-side database is needed.

## Run and deploy

Use Node.js 20.9 or newer:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. `npm run build` produces a static site in `out/`, suitable for Vercel or another static host. Development and production builds use Webpack to avoid Chakra UI hydration mismatches with Turbopack. Install dependencies before building: the `postinstall` script copies the solver's JavaScript and WebAssembly files into `public/solver/`. Run `npm test` and `npm run lint` to check the project.

Use the sidebar to manage qualifications, shifts, positions, and employees, generate or edit schedules, and export or restore backups. On mobile, open the navigation using the menu button. Select a month and enter a four-digit year to generate a schedule. On each management page, use Add new or the row's edit and delete icons; changes in a form are saved only when you select Save. Renaming a qualification updates its references in the current configuration. Deleting a qualification or shift removes its references from the current configuration, but saved schedules remain unchanged.

## Scheduling rules

Define qualifications, 8-hour shift types, employees, and positions. For each employee, select qualifications and shift types they cannot work. For each position, select its required shift types and weekdays. Every selected shift requires one employee; a position with selected qualifications can be filled by anyone with **any one** of those qualifications. An empty qualification list means anyone is eligible.

Generation covers the complete Monday–Sunday weeks intersecting the selected month. Each employee must work exactly five shifts per week, at most one per calendar day. Shifts touching or overlapping (such as a night shift immediately followed by a morning shift) are prohibited. No additional rest interval, overtime, leave, preferences, fairness, or cook-first substitution rule is modeled.

Shift times use a fixed 24-hour wall clock; daylight-saving transitions are not accounted for. Check local labor and qualification requirements before using a schedule.

If there is no feasible solution, the app minimizes the sum of uncovered shifts and deviations from five weekly shifts, while retaining eligibility, daily and rest constraints. The result is one possible minimum combined relaxation, not necessarily the only explanation or a unique set of conflicting rules. A solver timeout is reported separately and does not prove infeasibility.

Saved schedules are displayed as Monday-first calendars, including the adjacent days in full weeks. Weekend days are shaded; each day groups its shift selectors into position columns. Scroll horizontally when needed to see the full calendar.

Saved schedules are independent snapshots. **Overlapping weeks in different months are not synchronized, and shifts outside a generated range are not checked.** Review neighboring schedules together before using them operationally. Configuration changes do not alter previously saved schedules. Edits are staged so swaps can be made together; saving is blocked until every rule is satisfied again.

## Data and privacy

Configuration and schedule history are stored in the browser's local storage, on that device and origin. They do not automatically sync between browsers or devices and can be lost when browser data is cleared. Export a JSON backup regularly, and use Restore to replace all local data from a backup. Backups contain employee details; store them securely. The solver runs in a Web Worker on the device.
