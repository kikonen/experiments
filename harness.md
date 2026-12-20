# Project Rules - harness_test

## Code Style

- Preserve existing formatting and style when editing - do not reformat
  untouched code.
- In comments you avoid longessays and prefer tight one liners.
- You don not write issue numbers in comments.
- You write only brief documentation in `doc/<topic>.md`, not in a source-files.
- You prefer brief documentation.
- You write one topic per documentation file.
- Prefer small, focused methods; keep classes cohesive.
- Lines should be at maximum 90 characters long.
- Text files must retain trailing newline in the end

## PR Workflow

- Never commit directly to `master`. Always create a feature/fix branch
  first, commit there, open a PR, and merge with rebase. Committing on
  `master` and re-branched afterwards is an ugly habit and risks pushing
  unreviewed changes straight to `master`.
- If work was already committed to `master` by mistake, it must be moved off:
  reset `master` back and rebase the branch onto it. Ask before rewriting
  any history that may have been pushed.
- When merging a pull request, use **rebase** (`gh pr merge --rebase`)
  so commits land on `master` as a clean linear history - no merge
  commits. Only fall back to a regular merge if the rebase fails
  (e.g. conflicts) and say so explicitly.
- BEFORE merging, bring the branch up to date IN THE WORKTREE: fetch, then
  rebase it onto the current `origin/master` (`git rebase origin/master`).
  A GitHub rebase-merge only proves the commits apply cleanly TEXTUALLY;
  if `master` moved since the branch was cut, interacting changes can be a
  semantic conflict - no textual conflict, broken code and/or tests on
  `master`. After the worktree rebase, re-run the FULL suite (`bin/rspec`)
  on that merged shape: what you test must be what lands on `master`.
- Do NOT merge a PR automatically. Open the PR, then stop and let the
  user test the changes first - merge only after the user explicitly
  says to.
- The PR body should state that it will be merged with rebase.
- After a merge, delete the local feature branch (the remote ref is already
  removed by GitHub on merge, so `git fetch --prune` clears the stale
  `remotes/origin/...`). No dialog needed - this is the standing habit.
  A rebase merge rewrites the commit so `git branch -d` refuses ("not fully
  merged"): confirm the content is identical to `master` first
  (`git diff <branch> master --stat` is empty), then force-delete.
- A rebase merge lands its rewritten commits on `origin/master`, so the
  main checkout silently falls behind and the next branch cut or session
  starts from a stale tip. As the LAST step of post-merge cleanup,
  fast-forward the main checkout's `master` to `origin/master`
  (`git -C <main-checkout> fetch --prune` then `merge --ff-only
  origin/master`; `bin/wt-update` does the same for the linked worktrees).
  Local `master` never diverges - merges happen on GitHub - so `--ff-only`
  cannot fail; if it does, local `master` carries commits of its own and
  that is investigated first, never force-pushed past.

## Worktrees: Working On and Testing Several PRs At Once

- Do NOT switch branches in the main checkout to start work on, or to test,
  another PR: that swaps the harness's working context, so only one branch is
  "active" at a time and a live session sees its files change under it. Use a
  `git worktree` instead - a second full checkout sharing the one object store,
  so several PR branches sit on disk at once and are worked on independently.
  Keep the main checkout on `master` (or the branch you are actively editing).
- Starting work: `bin/wt-add <branch>` fetches, then checks the branch out into
  `.worktrees/<slug>` (creating it off origin's default when it does not yet
  exist), and you do the work there - never by switching the main checkout.
  `bin/wt-add <PR-number>` checks an existing PR's branch into
  `.worktrees/pr-<N>` to inspect it or run its tests.
- A worktree is only coherent if every call is scoped to it. The session's
  declared `working_dir` (and where the session is saved) may be the main
  checkout while the branch you edit lives in `.worktrees/<slug>`; the file
  tools, the bare `git.*` tools, and a bare `bin/rspec` then resolve against
  `master`, not your branch, and can silently test or edit the wrong tree.
  Cleanest: root the session AT the worktree (its seeded `.harness/` makes that
  work), so `working_dir`, grants, and the command CWD all agree. Otherwise
  prefix every file path with `.worktrees/<slug>/` and `cd` into it (or
  `git -C <path>`) for every shell/git command.
- The helpers keep each worktree under `.worktrees/` inside the repo root
  (gitignored), and seed the gitignored setup a fresh checkout does not inherit
  (`.env`, `.harness/{sandbox,config.yml,allowed_commands.yml,
  allowed_hosts.yml}`; `local/` opt-in via `WT_LINK_LOCAL=1`) and run
  `bundle check/install`. In a worktree `bin/rspec` uses that worktree's own
  `Gemfile.lock` (the shared gemset usually satisfies it, so bundle is a no-op).
  Helpers: `wt-add` (above), `wt-list [id|glob]` (path, branch and a brief
  status per worktree - uncommitted counts, ahead/behind, plus `--pr` for the
  PR state; an id or glob argument scopes the list), `wt-remove [--force]
  <path|branch|PR-number|dir>` (refuses the main checkout), and `wt-update`
  (fetch + fast-forward each linked worktree).
- Cleanup: KEEP a worktree until its PR is MERGED. A worktree holding active
  work must stay on disk so the change stays testable - do NOT `bin/wt-remove`
  it just because the PR is open. Remove it only in the post-merge cleanup,
  together with deleting the merged local branch (see PR Workflow above).
- The one exception: a worktree made ONLY to inspect or run someone ELSE'S
  already-open PR is throwaway - `bin/wt-remove` it once its tests have run.

## Agent Orchestration

- Split large builds across parallel writer sub-agents - one owner per
  independent piece - then have a separate reviewer agent judge the assembled
  result. The main session keeps architecture, integration, commits and merges.
- Visual deliverables (favicons, page styling, CSS art, preview images) must
  pass an independent style-judge sub-agent BEFORE commit or presentation:
  render, point a fresh-eyes agent (new context + vision) at the screenshots,
  get a SHIP/FIX verdict, act on it, then commit. The author's own visual
  check misses flaws their design choices biased them toward.
- Route visual review through sub-agents: the main session's inline image
  budget depletes over a long session; a fresh sub-agent sees the same pixels
  reliably.
- Use read-only explore sub-agents for investigations that would bloat the
  main context (code reading, usage checks) - they return short findings
  instead of file contents.
- Sub-agents never merge PRs, deploy, or touch `master`: those stay with the
  main session under the PR Workflow rules and the user's explicit go-ahead.
