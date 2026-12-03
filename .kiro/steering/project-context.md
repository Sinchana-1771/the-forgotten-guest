---
inclusion: always
---

# The Forgotten Guest: project context

Read this before changing anything. It describes the project as it exists in this repository, plus the product decisions that have been made while building it. Where something is an assumption or is not done yet, it says so.

## What this is

A first-person, scroll-and-click 3D experience set in a haunted vintage hotel. The hotel is a place where a guest entrusts intentions they may forget (ideas, projects, links, plans) and where the hotel later writes back. It is deliberately not a dashboard: the hotel is the interface.

Tone of the hotel's voice: observant, patient, warm, slightly unsettling. It does not coach, scold, score or shame. Short lines. No streaks, no achievements, no completion rankings.

## Stack (verified from `package.json`, `tsconfig.json`, `server/`)

- Frontend: TypeScript (strict, `noUnusedLocals`/`noUnusedParameters` on), Vite 8, Three.js 0.187, GSAP 3.15. No UI framework; DOM is built with small `h()` helpers.
- Backend: one Node API (`server/index.mjs`) using local `node:sqlite` for development/tests and asynchronous PostgreSQL through `pg` when `DATABASE_URL` is configured. `api/[...path].mjs` exposes the same handler as one Vercel Function.
- Accounts: Supabase email/password Auth with `HttpOnly` access/refresh cookies. PostgreSQL requests switch to the restricted `authenticated` role and set a verified transaction-local user id for forced RLS.
- Tests: `playwright-core` driving the installed Microsoft Edge (`channel: 'msedge'`) for browser journeys; plain Node scripts for server and hosted account checks.
- Runtime dependencies are `gsap`, `three`, `pg`, and `@supabase/supabase-js`. Do not add a framework, ORM or another service without a clear reason and the user's agreement.

## Run and verify

- `npm run dev`: starts the server (port 8787) and Vite (port 5173) together; Vite proxies `/api` to the server. `npm run dev:web` is Vite alone.
- `npm run build` then `npm start`: the server serves `dist/` and the API on one origin.
- `npm run typecheck`: `tsc --noEmit` over `src/` only (`server/` and `scripts/` are plain `.mjs` and are not type-checked).
- `npm run test:server`: starts its own server on scratch databases and checks validation, scheduling, decisions, deletion, guest isolation, and the AI validators with a mock model. Expect 60 checks.
- `node scripts/hotel-test.mjs`: full browser journey through four floors and twelve rooms; needs `npm run dev` running. Expect 82 checks.
- `node scripts/part1-test.mjs`: physical elevator controls, four floor reveals, floor-specific apparition paths, reduced motion, continuous music/audio state, captions and room routing. Expect 52 checks.
- `node scripts/atmosphere-test.mjs`: verifies default-on browser unlocking, music continuity, room ambience, cached revisits and audio/animation lifecycle. Expect 20 checks.
- `node scripts/perf.mjs <label> [mobile]` and `node scripts/room-perf.mjs <label> [mobile]`: record renderer counts and sampled headless FPS in `shots/`.
- `npm run db:migrate`: applies the checked-in PostgreSQL/RLS schema (requires hosted database secrets).
- `npm run db:import-sqlite`: read-only local guest inventory; copies one explicitly selected guest only when migration environment values are set.
- `npm run test:hosted`: deployed registration/persistence/isolation smoke test; requires the Vercel URL and two verified test accounts.
- Visual work must be checked in real screenshots from the guest camera, not only by a clean typecheck. Screenshots go to `shots/` (ignored by git).

## Architecture

```
src/main.ts            composition root: scene, render loop, wiring, click handling
src/core/              Engine (renderer, camera, FOV and side inset), CameraRig + ScrollDriver (scroll path),
                       audio (one procedural Web Audio manager: scenes, cues, local voice/captions), settings
src/journey/           keyframes (exterior to reception camera path), dialogue (concierge script),
                       sequence (JourneySequence: elevator, transformation, apparition, corridor, rooms)
src/world/             exterior, reception, elevator, landing (corridor), apparition, floorDressing (lazy),
                       rooms3d (12 rooms), decor (shared materials and props), textures (procedural canvas textures)
src/data/              floors.ts (floors and rooms: the single source of truth), store.ts (API client + cache)
src/ui/                rooms.ts (the 12 room interfaces), privacy.ts
server/                index.mjs (shared local/Vercel routes), db.mjs (SQLite adapter), postgres.mjs (RLS adapter),
                       auth.mjs (Supabase sessions), migrations/, logic.mjs (rules), ai.mjs (provider + validators)
api/                   one catch-all Vercel Function importing the shared server handler
scripts/               dev/test/migration scripts; hotel-test (82), part1-test (52), atmosphere-test (20),
                       hosted account checks, performance and screenshot capture
```

Conventions that hold throughout:

- A world module returns `{ group, update(dt) }` (the `World` interface in `exterior.ts`). Scene objects are procedural: canvas textures, primitives, lathes, instancing. There are no image or model assets.
- GSAP's ticker is the single clock. `gsap.ticker.lagSmoothing(0)` is set; do not add a second render loop.
- While `JourneySequence` is active it owns the camera; the scroll `CameraRig` is skipped. The camera is only repositioned while the screen is fully black (`#scene-fade`). Everything else is a continuous tween.
- The exterior and reception are hidden while the guest is upstairs (`setEnvironment`), because their lights and sky dome are scene-wide. The elevator and corridor sit at y = -100 and rooms at y = -300.
- Floor and room numbers come from `src/data/floors.ts` only. Do not hardcode a room number elsewhere; a door must never say 202 and open 201.
- Comments explain why, not what. Two-space indentation, single quotes, semicolons.
- Do not rebuild or replace working scenes. Make targeted changes and preserve the exterior and reception unless asked.
- `src/data/` is source code. The root `/data/` directory holds the local SQLite file and is git-ignored; keep that rule anchored.

## Product decisions (established with the owner)

- Four floors, three rooms each, twelve rooms: 1 The Archive (101 Check-in Chamber, 102 Registry of Intentions, 103 Cabinet of Reasons); 2 The Forgotten (201 Waiting Room, 202 Letter Room, 203 Echo Chamber); 3 The Unfinished (301 Workshop, 302 Worktable, 303 Blueprint Room); 4 The Departed (401 Room of Release, 402 Lost and Found, 403 Final Ledger). Rooms 102, 202 and 302 must stay valid.
- The elevator panel explains each floor (number, name, a line of the hotel's voice, a plain purpose) before the guest chooses and confirms. Keep it a physical object in the car.
- Four equally dignified decisions on a letter: Continue, Return Later, Archive, Release. None is presented as the right one.
- Return dates are a hard floor: an entry never surfaces or can be answered before its date. Only one letter is active at a time. Deferring gives no priority (letters are ordered by return date, then entry time).
- Release and Archive are states with dated events, never silent deletion. Recovery is always an explicit guest action. Permanent erasure needs explicit confirmation, removes the text, notes, steps, letters and decision records, and is honest that host backups may keep a copy for a while.
- The ledger records archive, release and recovery. It does not record whether anything was finished; never add a completion state, score or ranking.
- No fake or demo data presented as the guest's own. Keep any test data isolated from real guest data.

## Rules the code currently uses that are assumptions

These were chosen as defaults because the project had no earlier rules. Change them only with the owner, and change them in `server/logic.mjs`:

- Default return date is 7 days out, and may be at most 5 years ahead.
- Return Later moves the date 7 days from today and is allowed 3 times; after that the guest must Continue, Archive or Release.
- "Today" is computed on the server in the guest's own time zone (sent as `X-Guest-TZ`).

## Data and privacy

- The browser holds no source of truth. `src/data/store.ts` caches what the server last said and sends every change to the server first. If the server is unreachable, the rooms say so; do not pretend data is saved.
- Hosted mode requires a Supabase account for personal records. Visitors may explore every scene and room without one. The Vercel function validates the account, and forced PostgreSQL RLS independently scopes every row through the account-owned guest container.
- Local mode retains the anonymous `fg_guest` SQLite behavior so the existing regression suite and backup remain usable. `data/hotel.db` is a migration source and must never be overwritten by a hosted import.
- Mutating requests require `x-requested-with: forgotten-guest`; hosted requests also receive same-origin validation.
- AI processing is account opt-in. Provider keys, Supabase service credentials and PostgreSQL URLs are server-only environment values and must never use a `VITE_` prefix.
- The privacy and account panels must stay accurate: account identity, stored data, AI consent, export, record erasure and account deletion.

## AI rules

- AI runs only on the server and is optional. The hotel works fully without it; letters fall back to text written from the record and are labelled as such.
- Used for three things only: the resurfacing letter, Echo Chamber themes, and Blueprint Room possibilities. Room 103 grouping is plain word-overlap, not AI.
- Strict grounding: use only the entry (or entries) sent; quotations must appear word for word in the guest's text; numbers must come from the record; never state feelings, motives or memories; never present a suggestion as something the guest planned; never use released entries; a letter never includes other entries. Every reply is parsed and validated in `server/ai.mjs`, and anything that fails is discarded.
- Connections need real evidence: at least two shared distinctive words, or the same website, with verbatim quotes. A single shared word is not a connection. If there is too little data the room stays quiet.
- Status of testing: AI has been exercised only through a deterministic mock model (honest and deliberately lying variants). No real provider has been tested.

## Performance, accessibility and mobile

- Must run on laptops and phones. Prefer instancing, shared geometry and materials, procedural textures, and few lights (rooms use two). No shadow maps. The engine lowers pixel ratio adaptively and never raises it.
- Respect `settings.reducedMotion`; sound is intended on but Web Audio remains locked until the first permitted interaction. One procedural music layer persists across scenes. Muting stops music, ambience, cues, voice and elevator hum.
- Rooms and floor dressing are built lazily and cached. Disposal of cached geometry and textures is not implemented yet.
- The elevator uses four raycastable 3D buttons; the HTML directory is a companion and `#panel-open` is the keyboard/touch fallback. Corridors expose three room buttons for narrow screens.
- The phone bell distance and a full 390 x 844 journey through all four floors were verified during Part 1. Headless software-rendered FPS is comparative and not a device benchmark.

## Known gaps (do not claim these are done)

- The twelve room environments are dressed from a shared prop kit and are not yet individually distinctive; that is Part 2.
- No recorded voice or music files exist. Floor lines use captions and an installed local browser voice when one is available. The score and ambience are original procedural Web Audio. Audio lifecycle and gain state are tested, but timbre and recording balance still need a human listening pass.
- Cached room and floor resources are not disposed. The final mobile headless sample ranged from 41 to 60 FPS; real-device performance has not been measured.
- No real AI provider has been tested; no automated mobile test of the room interfaces exists.
- Supabase/PostgreSQL migrations, email verification, RLS isolation and Vercel deployment are implemented but not configured or exercised against a real project yet. Do not claim hosted accounts are complete until `npm run db:migrate` and `npm run test:hosted` pass on the deployed URL.

## Working agreements

- Investigate before editing. Keep changes targeted and reversible.
- After each stage: typecheck, run the relevant tests, inspect screenshots, then report what changed and what was verified.
- Never claim something works unless it was run. Never force-push or rewrite history; commits are conventional (`feat(scope):`, `fix:`, `chore:`, `test:`).
- Files that are intentionally untracked in the working copy (a recovered session transcript, debug output, one-off diagnostic scripts, a stray empty `elevator.ts` in the repository root) must be left alone.
