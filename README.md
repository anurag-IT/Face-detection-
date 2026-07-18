# SENTINEL

Face recognition watchlist app I built with Next.js 14 + Supabase. Runs as a PWA
so it can be installed straight from the browser on a phone.

Two roles:

- **Admin** (`/admin`) - adds wanted persons to a watchlist (case details + 2-5
  face photos). Face descriptors get computed right in the browser during
  enrollment. Also gets a live feed of detections.
- **Operator** (`/scan`) - opens the phone camera and matches faces against the
  watchlist in real time. On a match: red bulletin alert with the person's
  details, GPS location, captured frame, and a beep. The detection is saved so
  the admin sees it instantly.

All face recognition runs client-side with
[@vladmandic/face-api](https://github.com/vladmandic/face-api) (TensorFlow.js),
so no images ever hit a third-party recognition API.

> Note: this is a demo/college-project style build, not a production
> surveillance system. Test it on yourself.

## Setup

You need Node 18+ and a free [Supabase](https://supabase.com) project.

```bash
npm install
npm run download-models   # pulls the 3 face-api models (~7MB) into public/models
```

The models are served from the app's own origin instead of a CDN. The
`prebuild` script re-downloads them on every build, so Vercel picks them up
automatically - no need to commit the .bin files.

### Supabase

1. Create a project on supabase.com
2. Open the SQL Editor, paste the whole of `supabase/schema.sql`, run it.
   It creates the tables (`profiles`, `watchlist`, `face_samples`,
   `detections`), RLS policies, the two storage buckets (`mugshots`, `frames`),
   a signup trigger that fills `profiles`, and enables realtime on `detections`.
   Safe to run twice.
3. Authentication → Providers → Email → turn **off** "Confirm email" (otherwise
   you have to click a confirmation link for every test account).

### Env vars

```bash
cp .env.local.example .env.local
```

Fill in both values from Project Settings → API:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

### Run

```bash
npm run dev
```

Camera and location work on localhost. On a phone you need HTTPS (deploy it, or
tunnel with `npx cloudflared tunnel --url http://localhost:3000`).

## Deploying (Vercel)

1. Push the repo to GitHub
2. Import it on vercel.com → add the two `NEXT_PUBLIC_SUPABASE_*` env vars when
   it asks → Deploy
3. Open the URL on your phone → browser menu → Add to Home Screen

## Trying it out

1. Sign up as **admin** → enroll yourself with 2-3 clear photos (each photo
   shows FACE OK once a face is found)
2. Go to `/scan` (admins can open it too, handy for testing alone), hit Start
   Scan, allow camera + location
3. Point it at your face → red bulletin fires, and the detection shows up on
   the admin page in real time

If matches don't fire, bump the sensitivity slider up a bit (default 0.55) and
get better lighting. Enrolling 3-4 photos from slightly different angles helps
a lot.

## How matching works

Each enrolled photo produces a 128-dim descriptor (stored as `float8[]` in
Postgres). The scanner computes descriptors for faces in the video feed
(~7fps, tiny detector at 320px input) and takes the minimum Euclidean distance
against all samples of all people. Distance under the threshold = match, with
`1 - distance` shown as confidence. Same person won't re-alert more than once
per 6 seconds.

Matching is client-side after fetching the watchlist once at scan start. If the
watchlist ever got big this should move server-side (pgvector), but for a demo
watchlist it's instant.

## Stack

- Next.js 14 (App Router), TypeScript, Tailwind
- Supabase - auth, Postgres with RLS, storage, realtime
- @vladmandic/face-api for detection/landmarks/descriptors
- PWA via a small hand-rolled service worker (caches the model files)
