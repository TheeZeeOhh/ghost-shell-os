# Ghost Shell OS

> **Star this repo** to follow the build. Join [r/GhostShellOS](https://reddit.com/r/GhostShellOS)!


**A desktop of your own — files, terminal, editor, browser, desks, and
recovery, owner-only, in one place. V2: the living desktop.**

Ghost Shell OS is a windowed Afro-Gothic desktop over a large virtual
workspace (`v:/`), with drag-and-drop upload, an allowlisted English
terminal (never a shell), a Monaco editor with Vim mode, rich previews, a
sandboxed Internet Browser, life desks (One Thing, Housing, Night Shift,
Money, creative vaults), Tonight/Cortex/Recovery/Trust/Realms/Relay, a
Prompt Library, sanitized Showcase Screenshots, Sanctuary (private
check-ins), the TERMINAL DAW, Book Studio, a Video Creator, SanctuaryVPN
(real via your own Tailscale tailnet), 12 wallpapers, full-screen mode,
and a GitHub Install Tree app. Nothing sends, posts, applies, or pays on
its own — Relay writes internal text packets, Cortex quotes with
citations, and every desk is read/track only.

> This tree ships a clearly-labelled **DEMO desk seed**
> (`server/src/desks-content.ts`). No one's personal housing, money,
> names, dates, accounts, or tailnet addresses are in here. Replace the
> seed with your own recorded context, with source dates.

## Screenshots (sanitized demo scenes)

| Desktop | Files | Terminal |
| --- | --- | --- |
| ![Desktop](screenshots/desktop.png) | ![Files](screenshots/files.png) | ![Terminal](screenshots/terminal.png) |

| Housing War Room | Purple Room | IRN Browser | Internet Browser |
| --- | --- | --- | --- |
| ![Housing](screenshots/housing.png) | ![Purple Room](screenshots/purple-room.png) | ![IRN Browser](screenshots/irn-browser.png) | ![Internet Browser](screenshots/internet-browser.png) |

Every screenshot is a drawn demo scene with invented sample data,
labelled "SHOWCASE DEMO · sanitized sample data" in the image.
Regenerate them any time from the in-OS **Showcase Screenshots** app
(1920×1200 PNG export).

## Run it standalone (no Muse needed)

The full tree builds and runs outside Muse. The one Muse-only
dependency, `@hatch/space-sdk`, is replaced by a small local stub package
in `standalone/space-sdk/` (wired in via `package.json`), covering exactly
what the app imports:

| Import | Stub |
| --- | --- |
| `@hatch/space-sdk` | `defineAction` (identity), `z` (zod), `Ctx`/`ActionsModule` types |
| `@hatch/space-sdk/client` | `createActionClient` (POST `./actions`), `spaceQueryClient`, `bytesToBase64` |
| `@hatch/space-sdk/pdf` | `PdfViewer` via the browser's own PDF viewer + download fallback |
| `@hatch/space-sdk/fields` | `actionFields` runtime proxy (macro import rewritten at build; server still validates) |
| `@hatch/space-sdk/build` | `buildClient()` via Bun.build + Tailwind, code-split so Monaco stays lazy |

```bash
bun install        # installs deps + links the local stub package
bun run build      # client -> client/dist (incl. PWA sw.js), server bundle
bun run start      # standalone server on http://127.0.0.1:4173
bun run typecheck  # client + server TypeScript
```

`standalone/server.ts` serves `client/dist` and answers actions with the
**same server code** the Muse Space runs (`server/src/actions.ts`),
backed by SQLite (`bun:sqlite` + drizzle-orm; `drizzle/*.sql` migrations
applied once) and on-disk blobs, both under `./data/` (override with
`GHOST_DATA_DIR`). Env: `PORT` (4173), `HOST` (127.0.0.1), `GHOST_TOKEN`
(optional bearer token for `/actions` + `/blobs`; the browser reads it
from `localStorage.ghostToken`).

**Security:** single-owner local app — whoever can reach the server is
the owner. Keep it on `127.0.0.1` (kiosk/desktop), or set `GHOST_TOKEN`
and put it behind HTTPS / your tailnet. Never publish it open.

**Debian 13 kiosk VM** (boots straight into Ghost Shell OS full screen):
see [docs/KIOSK.md](docs/KIOSK.md) — 4 GB RAM / 2 CPUs is plenty.

## Run it as a Muse Space (the original home)

Give this repository to your Muse:

```text
Please build Ghost Shell OS from https://github.com/TheeZeeOhh/ghost-shell-os
as a TypeScript Muse Space. Read README.md first. Do not install anything
as a skill. The desk content in server/src/desks-content.ts is a DEMO seed —
ask me what my real desks should say before you replace it. Keep it
owner-only; nothing sends, posts, or pays.
```

The Space runtime provides the real `@hatch/space-sdk`, runs the
`drizzle/` migrations, and builds the client (`client/build.mjs`) and
server actions (`server/src/actions.ts`). Set your name, assistant name,
terminal username, and quota in `CONFIG` at the top of
`server/src/actions.ts`. (In a Space, drop the `file:./standalone/...`
dependency — the runtime supplies the SDK; the standalone stub is only
for outside Muse.)

## Install as an app (phone / Mac / desktop)

From a standalone-hosted copy over HTTPS (or the local server), Ghost
Shell OS is an installable PWA: manifest, 192/512/maskable icons, and a
service-worker offline shell in `client/public/`.

- **iOS Safari:** Share → Add to Home Screen
- **Android Chrome:** ⋮ → Install app
- **macOS Safari:** File → Add to Dock
- **Chrome/Edge desktop:** address-bar Install icon

Full steps and honest limits (offline = cached shell only; files/desks
need the server) are in [docs/INSTALL.md](docs/INSTALL.md).

## What's in the tree

```text
client/
  index.html  build.mjs  tsconfig.json
  public/     manifest.webmanifest, sw.js, icons/ (192/512/maskable/apple-touch)
  src/        App (desktop shell), TerminalApp, EditorApp, Desks, BrowserApp,
              Consensus (Tonight/Cortex/Recovery/Trust/Realms/Relay),
              Showcase, PromptLibrary, GitHubInstall, Studio (Sanctuary,
              TERMINAL DAW, Ghost AI, Book Studio), SanctuaryVpn,
              VideoCreator, Wallpapers, SystemTrash, api, pwa, theme.css
server/src/   actions.ts, schema.ts, terminal.ts,
              desks-content.ts (DEMO seed), prompts-content.ts
server/       tsconfig.json
drizzle/      SQLite migrations 0001–0004 + meta/_journal.json
standalone/   server.ts (Bun server) + space-sdk/ (stub package)
screenshots/  7 sanitized demo PNGs
docs/         INSTALL.md (phone/Mac/desktop), KIOSK.md (Debian 13 VM)
space.json, package.json, tsconfig.base.json, bunfig.toml, .gitignore
LICENSE (MIT), NOTICE (upstream attribution)
```

Not included, on purpose: any database, `.env`/secrets, `node_modules`,
build output, `data/`, or a personal instance link. `.gitignore` keeps
them out.

## Safety model

- Owner-only: every action checks the verified owner (standalone: the
  local server itself is the boundary — see Security above). Desk content
  is served through owner-checked actions, never baked into the client
  bundle.
- Terminal is an allowlist parser mapped to safe operations — no shell,
  no SSH, no arbitrary execution. Uploads are data; executables, scripts,
  and credential files are refused by name and content.
- Internet Browser loads real pages in a sealed sandboxed frame; sites
  that refuse embedding get an honest "open externally" instead of a proxy.
- Data labels (Public / Personal / Never Here) gate export, Cortex,
  Relay, and snapshots. Sanctuary check-ins are Never Here and excluded
  from search/export. Labels are not encryption — delete what must not exist.
- ZIP exports carry `MANIFEST.json` + `SHA256SUMS.txt`; Recovery verifies
  them locally. Keep a verified copy off-platform.
- SanctuaryVPN never stores private keys and refuses payloads containing
  them. The real tunnel is your own Tailscale tailnet; browser traffic
  inside the OS is not routed through it, and demo servers are labelled demo.

## Apps

| App | What it does |
| --- | --- |
| Files | Virtual workspace `v:/` — folders, Recent, search, sort, multi-select, drag-and-drop upload (256 MiB/file), download, ZIP export with checksums |
| Terminal | Allowlisted English commands (`ls`, `cd`, `cat`, `grep`, `tree`, `df`, `status`, …) over `v:/` — never a shell, tab completion, quick chips |
| Editor | Monaco with tabs, syntax highlighting, Vim mode (`:w`, `:q`), conflict-safe saving, text version snapshots |
| Preview | Images, PDF, Markdown, text/code, audio/video, ZIP contents — safely, uploaded HTML/SVG as source |
| Internet Browser | Tabs, bookmarks, history in a sealed frame; embedding-refusing sites open externally |
| Desks | One Thing, Housing War Room, Night Shift, TransPower, Ghost Fox Vault, Money Glance, Ghost Voice, Purple Room — dated, labelled, track-only |
| Tonight / Cortex / Recovery / Trust / Realms / Relay | One next action; cited search; checksum verify + versions; data labels + activity log; workspace presets; approval-gated internal packets |
| Sanctuary | Private check-ins + care list, Never Here, crisis resources; no medical advice |
| TERMINAL DAW | Multitrack mastering console, labelled demo tones, open-your-own-audio, mixer/EQ/limiter, LUFS |
| Book Studio | Flipbook links + KDP paste checklist; publishes nothing |
| Video Creator | Storyboard, captions, timeline, WebM preview export; Chosen template preloaded |
| SanctuaryVPN | Tailscale enrollment + exit-node steps, WireGuard config generator, leak checklist, travel mode |
| Prompt Library | Searchable templates, `{{variables}}`, copy-only — nothing auto-sends |
| Showcase Screenshots | Sanitized demo scenes, 1920×1200 PNG export |
| GitHub Install Tree | This tree, push/clone commands, install + kiosk instructions |
| System / Trash / Settings | Storage meters, honest limits; restore/permanent delete; theme, 12 wallpapers, full screen, low-energy mode |

## V2 — the living desktop

V1 was the desktop. V2 is Ghost living in it with you: the Ghost AI
panel (local allowlist, approval gates, no external AI), Sanctuary, the
TERMINAL DAW, Book Studio, working Realm presets, voice dictation, the
Video Creator, SanctuaryVPN, more wallpapers, full-screen mode, and the
standalone build in this tree. Owner-only throughout. Nothing sends,
posts, applies, or pays.

## Licence


DVUA License v1.0 - see [LICENSE-DVUA.md](LICENSE-DVUA.md). Built from the design/spec in [BUILD.md / SPEC.md of fuzionix/muse-os](https://github.com/fuzionix/muse-os) (tag 1.0.0, upstream MIT); attribution in [NOTICE](NOTICE). Unofficial community project, not affiliated with or endorsed by Meta.
