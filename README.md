# experiments

Browser-based experiments: games, simulations, and visual studies. Every
experiment is a self-contained HTML file (or a small folder) - no build step,
nothing to install.

**Live site:** https://play.ikari.fi/ - an index page with a card for
every experiment.

## Run locally

```
bin/serve
```

Serves the repo root on http://localhost:8000/ - open it and use the index
page as the launch pad for everything.

## Layout

```
index.html       front page: card grid linking every experiment
games/           games - pong, pocket planet (+ 3D editions), mini chess
simulations/     simulations - pond, 2D + 3D dance, pelican study
bin/             tools - serve, deploy, worktree helpers (wt-*)
```

## Deploy

```
bin/deploy
```

Publishes `index.html`, `games/` and `simulations/` to the web server,
which serves them at `https://play.ikari.fi/` - every link in `index.html`
is relative, so the page works at any mount point. The remote target is
deliberately kept
out of the repo: write `host:/absolute/path` (one line) into
`local/deploy-target` (gitignored), or set `DEPLOY_TARGET`. The remote
directory is swapped in via a staging sibling, so a failed upload never
leaves a half-updated site.