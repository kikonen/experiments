# Update the experiments index page

`index.html` at the repo root is the front door: a static card grid linking
every experiment. Pure HTML/CSS - no build step, no JavaScript.

## Flow

1. Preview with `bin/serve` -> http://localhost:8000/ (or `bin/serve 9000`).
2. Edit cards in `index.html`: they sit in `<ul class="grid">` under the
   `<!-- CARDS: ... -->` marker comment.
   - Add a card: copy one `<li class="card">` block; set href, title,
     description, tag. Art = an `<img>` in `.art` (preview PNG, 16:9
     object-fit:cover) or a pure-CSS `art-*` class.
   - Remove a card: delete its whole `<li>` block.
   - Keep descriptions truthful - skim the linked experiment first.
3. Verify:
   - every href resolves to a file on disk;
   - headless renders at 1440x900 and 390x844: nothing broken, zero console
     errors (Edge headless + SwiftShader recipe; see memory note
     `headless-visual-verification`).
4. Commit on the branch that carries the page and push - the open PR updates
   itself. Repo PR workflow applies: never commit straight to master.
5. Publish: `bin/deploy` (whitelist: index.html + favicon.svg + favicon.ico
   + games/ + simulations/;
   remote target from `local/deploy-target` or `DEPLOY_TARGET` - kept out of
   the repo on purpose; ssh port 23 via config; password prompt).

## Deployment

The site is deployed at https://play.ikari.fi/ (dedicated subdomain; it
formerly lived under a /experiments/ subpath on www). Keep every LOCAL url
relative to the page - no leading-slash paths, no absolute local URLs - so
page and cards work at any mount point. External absolute links (Google
Fonts, the source repo, the YouTube channel) are fine.
Check: `grep -nE '(href|src|url\()="/|localhost|file://' index.html`
must return nothing.

## Gotchas

- Fonts: Space Grotesk + Inter via Google Fonts, full system-stack fallback -
  the page must still look decent offline.
- Any new animation goes behind a `prefers-reduced-motion` media query.
- Cards without a real preview PNG use CSS art; keep new art in the same
  gradient/accent style so the grid stays cohesive.
- `bin/deploy` only publishes its SITE whitelist - a new top-level file or
  directory must be added to `SITE=(...)` in bin/deploy or it will not ship.
- The site icon is `favicon.svg` + `favicon.ico` at the repo root (the KI
  cube, transparent background); browsers that ignore SVG favicons fall back
  to `/favicon.ico`.
- The header carries the KI productions brand mark (inline SVG pixel letters
  + cube, links to the YouTube channel); the footer links the main page
  (https://www.ikari.fi/ - official; ikari.fi also resolves), the source
  repo and "KI productions" - keep all four when editing the layout. The
  main-page link is the only way visitors reach the contact info - never
  drop it.
