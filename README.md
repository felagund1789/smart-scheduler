# 📅 Smart Scheduler

A browser-only staff scheduling application for defining employees, qualifications, shifts, positions, and generating validated monthly schedules.

Built with **Next.js 16, React 19, TypeScript, Chakra UI, Zod, and HiGHS WebAssembly**. The application runs entirely in the browser: it needs no account, API server, or database.

## ✨ Features

- 👥 Manage employees, qualifications, shifts, and positions
- 📆 Generate Monday-first monthly schedules covering complete calendar weeks
- 🧮 Solve scheduling constraints with a HiGHS mixed-integer model
- ✏️ Stage and validate manual assignment edits before saving
- 🖨️ Print an employee or complete schedule for a saved month
- 💾 Export and restore versioned JSON backups
- 🌍 English and Greek interfaces
- 🎨 Blue, Forest, Plum, and Terracotta themes
- 📱 Responsive desktop and mobile navigation

## 🖼️ Interface

### Generated schedule

![Generated desktop schedule](docs/screenshots/schedule-generated.png)

### Desktop management

| Qualifications | Employees |
| --- | --- |
| ![Qualifications management](docs/screenshots/qualifications.png) | ![Employee management](docs/screenshots/employees.png) |

| Positions | Shifts |
| --- | --- |
| ![Position management](docs/screenshots/positions.png) | ![Shift management](docs/screenshots/shifts.png) |

### Mobile experience

| Navigation | Qualifications | Employees | Shifts |
| --- | --- | --- | --- |
| <img src="docs/screenshots/mobile-navigation.png" alt="Mobile navigation" width="390"> | <img src="docs/screenshots/mobile-qualifications.png" alt="Mobile qualifications" width="390"> | <img src="docs/screenshots/mobile-employees.png" alt="Mobile employees" width="390"> | <img src="docs/screenshots/mobile-shifts.png" alt="Mobile shifts" width="390"> |

## 🏗️ Architecture

```mermaid
flowchart LR
    UI[Next.js App Router UI] --> State[Browser localStorage]
    UI --> Model[Scheduling model builder]
    Model --> Worker[Web Worker]
    Worker --> HiGHS[HiGHS WebAssembly solver]
    Worker --> UI
    State --> Backup[JSON backup export/import]
```

- **App shell:** Route pages under `app/` use a shared client-side scheduler application.
- **Scheduling:** `lib/scheduler.ts` creates slots, builds the mixed-integer LP model, and validates generated or edited schedules.
- **Solver:** `public/solver-worker.js` loads the HiGHS WebAssembly solver and keeps computation off the UI thread.
- **Persistence:** `app/scheduler-app.tsx` manages local state and saved schedule snapshots. `lib/storage.ts` validates local data and backups with Zod.
- **User interface:** Chakra UI, Emotion, and application CSS provide responsive management tables, calendar controls, themes, and print styles.
- **Localization:** `lib/i18n/` contains English and Greek messages and locale state.

### Project structure

```text
app/                  Next.js routes and React UI components
lib/scheduler.ts      Scheduling types, slot generation, model, validation
lib/storage.ts        Zod-backed configuration and backup validation
lib/i18n/             English, Greek, and locale providers
public/               HiGHS Web Worker assets and solver binaries
scripts/              Dependency setup for solver assets
tests/                Scheduler and UI tests
docs/screenshots/     README interface screenshots
```

## 🧰 Technical decisions

- **Next.js static export:** `next.config.ts` enables `output: "export"` so `npm run build` produces deployable HTML, CSS, and JavaScript without an application server.
- **WebAssembly solver:** HiGHS runs locally in a Web Worker, preventing large models from blocking the interface.
- **Relaxed fallback:** When the primary model is infeasible, a relaxation minimizes uncovered shifts and weekly shift-count deviations while preserving eligibility and core rest constraints.
- **Versioned browser storage:** Configuration and schedules use a versioned `smart-scheduler-v1` local-storage record.
- **Independent snapshots:** Each saved month stores its configuration and assignments, so later configuration changes do not rewrite history.
- **Staged edits:** Schedule changes remain drafts until all constraints are validated; this allows employee swaps to be completed before the result is saved.
- **UTC calculation:** Month and week boundaries use UTC to avoid browser timezone shifts. Shift times use fixed wall-clock strings and do not model daylight-saving transitions.
- **Webpack builds:** Development and production builds use Next.js's webpack mode to avoid Chakra UI hydration mismatches with Turbopack.

## 🚀 Setup

### Requirements

- Node.js **20.9 or newer**
- npm

### Install and run

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The `postinstall` step copies `highs.mjs` and `highs.wasm` from the npm package into `public/solver/`. The files must remain in `public/` for the browser worker to load them.

### Build and deploy

```sh
npm run build
```

The static site is written to `out/`. Deploy that directory to Vercel, Netlify, GitHub Pages, or any HTTPS static host.

> Serve the directory with an HTTP server rather than opening `out/index.html` directly from the filesystem.

### Environment variables

No environment variables or secrets are required.

## 📖 Usage

### 1. Configure the schedule

1. Open **Qualifications** and add the skills or certifications required at work.
2. Open **Shifts** and define a name and 24-hour start time for each shift type.
3. Open **Positions** and choose qualifications and the weekdays on which each shift applies.
4. Open **Employees** and assign qualifications and unavailable shift types.

Use **Save** to persist a form, or **Cancel** to discard its draft. Copy icons create an editable prefilled copy. Renaming a qualification updates references in the current configuration; deleting qualifications or shifts removes those references while existing schedule snapshots remain unchanged.

### 2. Generate a schedule

1. Open **Schedule**.
2. Browse to the current month or a future month.
3. Select **Generate**.
4. Wait for the worker to finish.
5. Review assignments in the calendar.

Past months cannot be generated. A month can be regenerated after confirmation, replacing that saved snapshot.

### 3. Edit and save assignments

Select an employee from any slot's dropdown to stage an edit. Save the draft only after every schedule rule passes. Unsaved drafts trigger navigation or browser warnings before they can be discarded.

### 4. Print

For a saved month, choose **All employees** or one employee and select **Print schedule**. The print view is Monday-first, landscape-friendly, includes adjacent days in complete weeks, and labels unsaved edits.

### 5. Back up data

Use **Export backup** in the navigation to download `smart-scheduler-backup.json`. Use **Restore backup** to replace all local configuration and schedule history after validating and confirming the JSON file.

## ⚙️ Scheduling rules

- Generation covers complete Monday–Sunday weeks intersecting the selected month.
- Each selected position/shift/date slot requires exactly one eligible employee.
- A position with qualifications accepts an employee who has **any** of those qualifications; an empty list accepts anyone.
- Employees can be excluded from individual shift types.
- Employees work at most one shift per calendar day.
- Employees work exactly five shifts in every generated week.
- Shifts that touch or overlap are prohibited; the model uses a fixed 8-hour duration for rest checks.
- After finding a feasible schedule, the solver tries to preserve employee position/shift combinations within each week and prefers continuity on consecutive days.

The continuity pass rearranges each day's existing workers without changing employee days off. It is not a guarantee of globally maximum consistency.

The app does not model overtime, leave, individual preferences, fairness, or legal rest periods beyond the existing 8-hour shift-overlap rule. It does not calculate daylight-saving time. Check local labor, contract, and qualification requirements before operational use.

## ⚠️ Known limitations

- Shifts outside a generated month's Monday–Sunday range are not evaluated.
- An infeasible solve reports one possible minimum relaxation, not every conflict or a unique explanation.
- A solver timeout is reported separately and does not prove infeasibility.
- Browser local storage is origin-specific and is not automatically synchronized between browsers or devices.
- Backups contain employee names and should be stored securely.

## 🔐 Data and privacy

The application stores configuration and schedule history in browser local storage under the origin and device that opened it. Clearing browser data can remove this history.

All solver work is performed on the user's device. There is no account system, application backend, analytics integration, or automatic cloud synchronization in this project.

## 🧪 Development checks

```sh
npm test
npm run lint
npm run build
```

`npm test` runs the scheduler and React component tests. `npm run lint` checks the Next.js and TypeScript source.
