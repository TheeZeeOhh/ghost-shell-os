# Ghost Shell OS

**A desktop inside Muse — files, terminal, editor, browser, desks, and
recovery, owner-only, in one Space.**

Ghost Shell OS is a desktop-style [Muse](https://github.com/fuzionix/muse-os)
Space: a windowed Afro-Gothic desktop over a large virtual workspace
(`v:/`), with drag-and-drop upload, an allowlisted English terminal (never a
shell), a Monaco editor with Vim mode, rich previews, a sandboxed Internet
Browser, life desks (One Thing, Housing, Night Shift, Money, creative
vaults), Tonight/Cortex/Recovery/Trust/Realms/Relay, a Prompt Library,
sanitized Showcase Screenshots, and a GitHub Install Tree app. Nothing
sends, posts, applies, or pays on its own — Relay writes internal text
packets, Cortex quotes with citations, and every desk is read/track only.

> This tree ships a clearly-labelled **DEMO desk seed**
> (`server/src/desks-content.ts`). No one's personal housing, money, names,
> dates, or accounts are in here. Replace the seed with your own recorded
> context, with source dates.

## Screenshots (sanitized demo scenes)

| Desktop | Files | Terminal |
| --- | --- | --- |
| ![Desktop](screenshots/desktop.png) | ![Files](screenshots/files.png) | ![Terminal](screenshots/terminal.png) |

| Housing War Room | Purple Room | IRN Browser | Internet Browser |
| --- | --- | --- | --- |
| ![Housing](screenshots/housing.png) | ![Purple Room](screenshots/purple-room.png) | ![IRN Browser](screenshots/irn-browser.png) | ![Internet Browser](screenshots/internet-browser.png) |

Every screenshot is a drawn demo scene with invented sample data, labelled
"SHOWCASE DEMO · sanitized sample data" in the image. Regenerate them any
time from the in-OS **Showcase Screenshots** app (1920×1200 PNG export).

## Install

### Option A — as a Muse Space (the full OS)

Give this repository to your Muse:

```text
Please build Ghost Shell OS from https://github.com/TheeZeeOhh/ghost-shell-os
as a TypeScript Muse Space. Read README.md first. Do not install anything
as a skill. The desk content in server/src/desks-content.ts is a DEMO seed —
ask me what my real desks should say before you replace it. Keep it
owner-only; nothing sends, posts, or pays.
```

The Space runtime provides `@hatch/space-sdk`, runs the `drizzle/`
migrations, and builds the client (`client/build.mjs`) and server actions
(`server/src/actions.ts`). Set your name, assistant name, terminal username,
and measured quota in `CONFIG` at the top of `server/src/actions.ts`.

### Option B — installable PWA shell (phone / Mac / desktop)

Build the client and host `client/dist` over HTTPS as a top-level page
(e.g. GitHub Pages), then install it:

- **iOS Safari:** Share → Add to Home Screen
- **Android Chrome:** ⋮ → Install app
- **macOS Safari:** File → Add to Dock
- **Chrome/Edge desktop:** address-bar Install icon

Full steps and honest limits (offline = cached shell only; files/desks need
the Muse Space server) are in [docs/INSTALL.md](docs/INSTALL.md). The PWA
files live in `client/public/` (`manifest.webmanifest`, `sw.js`, icons
192/512/maskable + apple-touch) and are copied into `client/dist` at build.

### Build commands (reference)

```bash
bun install        # in a Muse Space, the runtime manages dependencies
bun run build      # build:server + build:client (see package.json scripts)
GHOST_STANDALONE=1 bun run build:client  # standalone PWA copy incl. sw.js
bun run typecheck  # client + server TypeScript
```

`package.json` uses portable registry versions. `@hatch/space-sdk` is
provided by the Muse Space runtime; outside that runtime you would need to
supply it (or stub the action layer) to typecheck/build the server.

## What's in the tree

```text
client/    index.html, build.mjs, public/ (PWA), src/ (desktop + apps)
server/    src/actions.ts, schema.ts, terminal.ts,
           desks-content.ts (DEMO seed), prompts-content.ts
drizzle/   SQLite migrations 0001–0004 + journal
screenshots/  7 sanitized demo PNGs
docs/      INSTALL.md (phone/Mac/desktop)
space.json, package.json, tsconfigs, bunfig.toml, .gitignore
LICENSE (MIT), NOTICE (upstream attribution)
```

Not included, on purpose: any database, `.env`/secrets, `node_modules`,
build output, or personal instance link. `.gitignore` keeps them out.

## Safety model

- Owner-only: every action checks the verified owner; desk content is
  served through owner-checked actions, never baked into the client bundle.
- Terminal is an allowlist parser mapped to safe operations — no shell, no
  SSH, no arbitrary execution. Uploads are data; executables, scripts, and
  credential files are refused by name and content.
- Internet Browser loads real pages in a sealed sandboxed frame; sites that
  refuse embedding get an honest "open externally" instead of a proxy.
- Data labels (Public / Personal / Never Here) gate export, Cortex, Relay,
  and snapshots. Labels are not encryption — delete what must not exist.
- ZIP exports carry `MANIFEST.json` + `SHA256SUMS.txt`; Recovery verifies
  them locally. Keep a verified copy off-platform.


## Apps

| App | What it does |
| --- | --- |
| Files | Virtual workspace `v:/` — folders, Recent, search, sort, multi-select, drag-and-drop upload (256 MiB/file), download, ZIP export with checksums |
| Terminal | Allowlisted English commands (`ls`, `cd`, `cat`, `grep`, `tree`, `df`, `status`, …) over `v:/` — never a shell, tab completion, quick chips |
| Editor | Monaco with tabs, syntax highlighting, Vim mode (`:w`, `:q`), conflict-safe saving, text version snapshots |
| Preview | Images, PDF, Markdown, text/code, audio/video, ZIP contents — safely, uploaded HTML/SVG as source |
| System | Storage meters and breakdown by type, honest limits (no fake CPU/memory) |
| Trash | Restore or permanently delete (confirmation; terminal `rm` only trashes) |
| Settings | Theme, accent, wallpaper, dock, editor/terminal options, low-energy mode, About + install panel, audit log |
| Internet Browser | Tabs, bookmarks, history in a sealed sandboxed frame; embedding-refusing sites open externally; never passwords/banking in frame |
| One Thing | One imminent thing, tiny first step, focus timer, parking lot |
| Housing War Room | Housing options as dated, sourced cards + calls checklist (demo seed in this tree) |
| Night Shift | Shift clock, leave-by lines, paycheck estimate (estimate only) |
| TransPower Desk | Community page queue/drafts — nothing posts itself |
| Ghost Fox Vault | Creative projects vault — book, video, show notes |
| Money Glance | Due dates only — no fake balances, nothing pays itself |
| Ghost Voice | Browser speech with captions, listen-and-caption where supported |
| Purple Room | Creative prompts and writing space |
| Tonight | One dated next action with source; snooze/done |
| Ghost Cortex | Cited search over files, desks, notes, prompts (Trash + Never Here excluded) |
| Ghost Recovery | Checksum ZIP export, local ZIP verify, version history |
| Trust & Labels | Public / Personal / Never Here labels, action gate, activity log |
| Ghost Realms | Contextual workspaces that open app sets together |
| Ghost Relay | Dry-run workflows with approval gates; internal dated text packets only |
| IRN Browser | Read-only status cards with verified links only; nothing sends/files/publishes |
| Showcase Screenshots | 7 sanitized demo scenes, 1920×1200 PNG export for Reddit/GitHub |
| Prompt Library | Searchable prompt templates with `{{variables}}`, favorites, copy, import/export — never auto-sent |
| GitHub Install Tree | This tree, in-OS: contents, sanitization checklist, push/clone commands, phone/Mac install |

Plus: draggable/resizable windows with layout restore, launcher, Ghost
Command palette (Ctrl/Cmd+K, allowlisted with previews), desktop icons,
dock, mobile full-screen sheets, and low-energy mode (bigger targets,
higher contrast, reduced motion, autosaving drafts).

## Configuration

- **Instance config** — `CONFIG` at the top of `server/src/actions.ts`:
  OS name, version, assistant name, your display name, terminal username,
  measured runtime/quota bytes (measure your runtime; the tree ships a
  labelled demo default), upload/ZIP caps.
- **Desk content** — `server/src/desks-content.ts` (DEMO seed here). Keep
  source dates on real cards; it is served owner-only, never bundled.
- **Starter prompts** — `server/src/prompts-content.ts`.
- **Starter bookmarks** — `STARTER_BOOKMARKS` in `server/src/actions.ts`
  (public links only in this tree).
- **Appearance** — wallpapers/accents in `client/src/App.tsx`, tokens in
  `client/src/theme.css`; PWA name/icons/theme in
  `client/public/manifest.webmanifest` + `client/public/icons/`.
- **Space metadata** — `space.json` (name, slug, entry, runtime).

## Development

```bash
bun install
bun run typecheck     # strict TS, client + server
bun run build         # server actions bundle + client bundle
GHOST_STANDALONE=1 bun run build:client   # + service worker, for PWA hosting
```

Layout: `client/src/` is the desktop and apps (registry-driven in
`App.tsx` — add an app by registering it and rendering its component);
`server/src/actions.ts` is the only client↔server boundary (typed actions,
owner-checked); `server/src/schema.ts` + `drizzle/` are the SQLite schema
and migrations; `server/src/terminal.ts` is the allowlist terminal.
Monaco + monaco-vim and fflate are bundled locally — no CDN at runtime.

## Community & books

- **Reddit:** [r/GhostShellOS](https://www.reddit.com/r/GhostShellOS/) —
  screenshots, install help, and release notes.
- **Ghost Fox** (135-page flipbook):
  https://online.fliphtml5.com/gjnom/print-interior/
- **Ember Fox** (32-page flipbook):
  https://online.fliphtml5.com/gjnom/aziza-anime-series-book/

## Attribution & licence

Built from the BUILD/SPEC design of
[fuzionix/muse-os](https://github.com/fuzionix/muse-os) at tag 1.0.0
(MIT) — see [NOTICE](NOTICE). This project is MIT licensed; see
[LICENSE](LICENSE). Unofficial community project, not affiliated with Meta.
