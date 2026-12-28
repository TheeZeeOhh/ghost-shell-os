# Install Ghost Shell OS on phone, Mac, or desktop

Ghost Shell OS is installable as a web app (PWA) from a **standalone-hosted
copy** — a copy served over HTTPS as the top-level page (for example GitHub
Pages or your own static hosting of `client/dist` after a build). Inside the
Muse shell the OS runs in a frame, and browsers do not offer "Install app"
for framed pages; the service worker is not registered there either.

## iPhone / iPad — Safari
1. Open the standalone copy in Safari.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. It opens full-screen from the fox icon.

## Android — Chrome
1. Open the standalone copy in Chrome.
2. Tap **⋮** → **Install app** (or **Add to Home screen**) → **Install**.

## Mac — Safari
1. Open the standalone copy in Safari.
2. **File → Add to Dock**. It lives in the Dock like an app.

## Mac / Windows — Chrome or Edge
1. Open the standalone copy.
2. Click the **Install** icon in the address bar (or ⋮ → *Cast, save and
   share* → *Install page as app*) → **Install**.

## Honest limits
- **Offline is shell-only.** The service worker (`client/public/sw.js`)
  caches the static shell — page, manifest, icons, assets — so the installed
  app opens offline to that shell. Your files, desks, notes, and settings are
  server data: they need the network and your owner session. No action POST
  is ever cached, and nothing syncs offline.
- **A purely static host serves the shell only.** The full OS (virtual
  workspace, terminal, desks, actions) runs as a Muse Space with its server
  (`server/src/actions.ts` + the database migrations in `drizzle/`). Install
  the shell for the icon and offline open; do the real work in your Space.
- Install requires HTTPS (or localhost for development).
