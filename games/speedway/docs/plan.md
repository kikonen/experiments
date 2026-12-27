# Speedway — plan

Rally 2D: C64-style top-down rally racing, playable in the browser.
Spec: `docs/spec.md` · contracts: `docs/architecture.md` · tracking: GitHub
issues, label `speedway`.

Posture: iterative, not one-shot — get a playable v1, then polish in
follow-up loops. Every step gets a proof: `node --test` for pure modules,
headless smoke test for the assembled page. Commit savepoints as we go.

## Milestones

- **M0 scaffold** — layout, config, contracts, placeholder `game.js`.
  done 2026-12-27
- **M1 parallel build (wave 1)** — DONE 2026-12-27: app shell + screens
  (W1 #6) · track system (W2 #7) · car physics + mesh (W3 #8) · audio (W4
  #9). Proven by 21 unit tests (`node --test games/speedway/test/`).
- **M2 integration (wave 2)** — `game.js` wiring + race logic + HUD
  (main session), AI driver (#11), particles (#12); headless Chrome smoke
  test. IN PROGRESS
- **M3 content + polish** — track tuning, car mesh polish, index card,
  independent style-judge pass (SHIP/FIX before commit)
- **M4 PR** — pr-review skill, open PR, user tests, rebase merge

## Division

Writers own their module group (file map in `docs/architecture.md`); the main
session owns `config.js`, `game.js`, integration, commits, PR and merges.
One owner per file.

## Decisions

- No Svelte — repo convention is buildless static pages; the spec allows it
  only "if needed", and a game loop does not need it.
- three.js 0.169 from CDN importmap, same as `simulations/dance3d`.
- Physics: custom force-based vehicle model (slip, drift, handbrake) instead
  of a rigid-body engine — deterministic, tunable, C64 spirit.
- Track = JSON tilemap, data separate from rendering → level-editor ready.
- Car mesh: sculpted procedural BufferGeometry first; optional Blender GLTF
  upgrade later with a single owner (the Blender instance is shared).
- Audio: procedural Web Audio with a lookahead scheduler
  (precedent: `simulations/dance3d/music3d.js`).
- Tests: node's built-in runner (`node --test`), zero dependencies; pure
  modules stay node-testable (three-importing ones use a test resolve-hook
  stub), the assembled page gets a headless smoke test.

## Status log

- 2026-12-27 — M0 done: worktree `.worktrees/speedway` (branch `speedway`),
  spec + plan + architecture + `config.js` + placeholder `game.js` committed;
  wave 1 writers launched; issues created.
- 2026-12-27 — W3 car done (#8) and W4 audio done (#9). Car step proven by
  `test/vehicle.test.js` + `test/damage.test.js` (12 tests, node --test).
  Audio is syntax-verified only — sound needs human ears at playtest.
  Follow-up parked: corner understeer tuning (W3 note: latGrip ~14 or
  maxSteer ~0.45) into #14. W1 shell + W2 track still running.
- 2026-12-27 — M1 COMPLETE: W1 shell (#6) and W2 track (#7) done; track
  proven by `test/tilemap.test.js` (21 tests total passing, incl. real
  track1.json validation + checkpoint/surface checks). Wave 2 launched:
  AI driver (#11) + FX (#12) writers; `game.js` integration + race logic by
  main session (#10).