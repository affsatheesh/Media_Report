# Newspaper Clipping Scanner

A mobile-friendly web app for scanning newspaper clippings, organizing them by
newspaper / category / page, and generating a shareable PDF report.

Everything runs in the browser — no backend, no database, no login. Data is
saved to the browser's local storage on the device using it.

## Deploy for free (no command line needed) — Vercel

1. Go to https://vercel.com and sign up (free, you can use your Google/GitHub
   account).
2. Click **Add New → Project**.
3. Choose **"Deploy without Git"** / drag-and-drop option (look for
   "Import a Template" screen, then a small link that says you can upload a
   folder instead — or simplest: zip this whole folder and drag the `.zip`
   onto the upload area).
4. Vercel auto-detects this as a Vite project. Leave all settings as default
   and click **Deploy**.
5. In ~60 seconds you'll get a live link like
   `https://your-project-name.vercel.app` — that's the URL to open on your
   phone.

## Deploy for free — Netlify (alternative, also drag-and-drop)

1. Go to https://app.netlify.com/drop
2. **Important:** Netlify Drop wants a pre-built `dist` folder, not the raw
   source. So first build it locally (see "Build it yourself" below), then
   drag the resulting `dist` folder onto that page.
3. You'll instantly get a live `https://your-site-name.netlify.app` URL.

## Deploy using GitHub (most reliable long-term option)

1. Create a free GitHub account if you don't have one: https://github.com
2. Create a new repository and upload all the files in this folder to it
   (GitHub's web UI lets you drag-and-drop files in directly — no command
   line needed).
3. Go to https://vercel.com → **Add New → Project** → **Import** your new
   GitHub repo. Vercel detects Vite automatically. Click **Deploy**.
4. Every time you (or I) update the code and push it to that GitHub repo,
   Vercel automatically redeploys — so updates show up on the same link.

## Build it yourself (only needed for the Netlify Drop method)

If you have Node.js installed on a computer:

```bash
npm install
npm run build
```

This creates a `dist` folder — that's what you drag onto Netlify Drop, or
upload anywhere else that hosts static files (GitHub Pages, Cloudflare
Pages, Firebase Hosting — all free too).

## Why it needs to be deployed to a real HTTPS URL (not just opened as a file)

Three things require a real `https://` address — they won't work if you just
double-click `index.html` on your computer:

- **Camera access** (`capture="environment"` opening the phone camera)
- **Native share sheet** (`navigator.share`, used by the "Generate & Share"
  button to hand the PDF to WhatsApp/email/etc.)
- **Tamil text in the PDF** — the app downloads a Unicode Tamil font from a
  CDN the first time it builds a PDF, which requires a live internet
  connection and isn't blocked by browser security the way local files can
  be.

Both Vercel and Netlify give you `https://` automatically, so once deployed
there, everything works as intended on an Android phone.

## A note on Tamil / Unicode text in the PDF

The app embeds a real Unicode font (Noto Sans Tamil, fetched at runtime from
a CDN) into every generated PDF, so newspaper names, category names, and
dates with Tamil characters render correctly instead of as garbled boxes.
This needs the device generating the PDF to have an internet connection at
that moment (the font is small and cached after first use). If a workplace
network blocks GitHub-backed CDNs (`cdn.jsdelivr.net`), Tamil text will fail
to render — let me know if that happens and I can switch to a different CDN
or bundle the font directly into the app instead.

## Project structure

```
index.html        — page shell
src/main.jsx       — React entry point
src/App.jsx        — the entire app (UI, camera/crop flow, PDF generation)
package.json       — dependencies (React, Vite)
vite.config.js     — build configuration
```

## Updating the app later

If you ask me to change something, I'll hand you an updated `src/App.jsx` (or
the full folder again). Just replace the file in your GitHub repo / re-upload
the folder, and the live site updates the same way.
