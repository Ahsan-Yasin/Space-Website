# Space Guide

A lightweight website that shows NASA's **Eyes on the Solar System** full-screen, with a small Earth button that opens an AI space guide. Ask for "Jupiter", "Artemis I flying past the Moon" or "freeze time on the 2024 eclipse", and the 3D view flies there. The guide also answers short space questions.

- **Frontend:** React + Vite, plain CSS, system font. About 80 KB gzipped.
- **Backend:** Express route `/api/chat` calling Claude with one tool, `set_scene`.
- **Database:** MongoDB, optional (chat history per anonymous browser, 7-day expiry).
- **Shared:** `shared/eyes.js` (URL builder and validation) and `shared/targets.json` (111 verified targets).

Step 0 research and test results: [docs/FINDINGS.md](docs/FINDINGS.md).

## How it works

1. The user asks something. The client sends the last 10 turns plus the scene it last set.
2. The server calls Claude with the `set_scene` tool. Its `target` field is an enum generated from `targets.json`.
3. The server validates the tool input: known target, time clamped to 1949-12-31 … 2049-12-30, integer rate clamped to ±94,608,000. It then **builds the Eyes URL itself**. Model output never reaches the iframe directly.
4. The client puts that scene into the iframe. Only the part after `#` changes, so Eyes flies the camera in place without reloading.

Control only goes one way: we can set the view, but we can't read it back (see Known limitations).

## Setup

Requires Node 22.9+.

```powershell
npm install
Copy-Item .env.example .env
```

Fill in `.env`:

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | Server-side only, never sent to the browser. Create one at console.anthropic.com. |
| `ANTHROPIC_MODEL` | no | Defaults to `claude-sonnet-5-5` (tested: replies in about 2–3 s, reliable tool calls). Change it here without code edits, e.g. `claude-haiku-5-5` for the cheapest and fastest replies. |
| `MONGODB_URI` | no | Turns on saved chat history. Without it the app works and history lives only in the page. |
| `PORT` | no | API port, default `8787`. |

## Run locally

```powershell
npm run dev
```

Open http://localhost:5173. Vite serves the client and forwards `/api` to Express on port 8787.

Production-style, single process:

```powershell
npm run build
npm start
```

Then open http://localhost:8787. Express serves the built client and the API with security headers (CSP allows framing only `eyes.nasa.gov`).

Tests (validation, URL builder, chat route with a fake Claude client):

```powershell
npm test
```

## Deploy

The app is a single Node service, so any Node host works. **Railway** or **Render**:

1. Push the repo and create a new Node service from it.
2. Build command `npm install && npm run build`, start command `npm start`.
3. Set `ANTHROPIC_API_KEY` (plus optionally `ANTHROPIC_MODEL` and `MONGODB_URI`, e.g. a MongoDB Atlas free cluster). The host provides `PORT`.

**Vercel:** this version uses a long-running Express server. To deploy on Vercel you would put `client/dist` on Vercel's static hosting and move `server/src/app.js` behind a serverless function (`api/[...path].js` exporting the Express app). The in-memory rate limiter would then need a shared store, such as Upstash Redis.

## Using it

- **Earth button (bottom right):** opens or closes the guide. A blue dot means a reply arrived while it was closed.
- **Reset camera:** flies back to the default framing of the current target. Eyes only re-frames when its route changes, so the app detours to a neighbouring route for 250 ms and comes back.
- **Overview:** the whole solar system.
- **Pause 3D:** unloads Eyes completely to free the GPU. Resuming reloads it.
- **Guided mode:** off by default, so clicking any planet or spacecraft in the 3D view opens it. Turning it on sets Eyes' `locked=true`, so only the guide moves the view. Switching reloads the 3D view, because Eyes reads display options only on load.

## Performance choices

- Eyes (WebGL, tens of MB of assets) **doesn't load until the user clicks "Enter the 3D view"**, so opening the site doesn't touch the GPU.
- No web fonts, icon fonts, animation libraries or UI kits. React and the target list are the whole bundle.
- No `backdrop-filter` over the 3D view. Blurring a live WebGL frame repaints every frame; the chat card uses a near-opaque surface instead.
- Scene changes use in-place hash navigation, not reloads.
- Eyes' HD textures and surface tiling stay at their defaults (off).
- The chat model (Sonnet 5.5 by default) runs at `effort: low` for quick replies.

## Safety and robustness

- Per-IP rate limit on `/api/chat`: 20 requests per 5 minutes.
- Input limits: 1,000 characters per message, last 10 turns, 16 KB body.
- Every failure (no tool call, invalid or unknown target, out-of-range date, API error, network failure) returns a friendly `reply_text` and **no scene**, so the view stays where it was. An invalid tool call gets one corrective round with the model first.
- Logs record status, latency, model, target and token counts. Never message text.
- The iframe sandbox allows only `allow-scripts allow-same-origin allow-pointer-lock`, the minimum Eyes needs. No popups, forms or top-level navigation.
- On Sonnet/Opus 5.x the server enables Claude's server-side refusal fallback (`fallbacks: "default"`). Haiku has no server-side fallback, so a refusal there just gets a friendly reply.

## NASA content and attribution

The 3D view is NASA/JPL-Caltech's Eyes on the Solar System, shown in an iframe and credited in the top-right corner. Eyes' own header bar (NASA logo and title) is cropped. NASA's own embed builder offers hiding the logo, and leaving out the insignia avoids suggesting NASA endorses this site. Keep the credit visible, and don't use NASA's name or logo in this site's branding. If the site becomes commercial, review JPL's image-use policy (jpl.nasa.gov/jpl-image-use-policy) first.

## Known limitations

- **One-way control.** Eyes is cross-origin and has no JavaScript API. We can set the URL but can't read the camera, the selected object or the clock. If you explore by clicking inside Eyes, the guide doesn't know where you went. Its "current scene" is only the last one it set.
- **Catalog-based targets.** The guide can only show the 111 targets in `shared/targets.json`. Eyes has about 845 entities; more can be added by appending `{id, display_name, type, aliases, path}` (moons need the `parent/moons/id` path). Events (`…/events/<id>`), compare and distance views aren't used yet.
- **Dates come from the model's knowledge.** The guide says when a time is approximate.
- **Display flags need a reload.** Toggling Guided mode reloads Eyes (about 5–10 s).
- **Depends on undocumented URL behaviour.** Routes, params, the 1949–2049 range and the rate limits were checked against the live app on 2026-12-12, but NASA doesn't document them as an API and could change them. The header crop assumes a 64 px Eyes header (`--eyes-header` in `client/src/styles.css`).
- **Rate limit is in memory.** It resets on restart and isn't shared across instances.

## Manual test checklist

Run with a valid key. Guided mode off unless noted. "Scene" is what the chip under the reply and the 3D view should show.

| # | Prompt | Expected scene / behaviour |
|---|---|---|
| 1 | Show me Jupiter | Jupiter, live, real time. Camera flies in place, no reload. |
| 2 | Take me to the day Artemis I flew by the Moon | `sc_artemis_1` around 2022-11-21 12:44 UTC; reply says the time is approximate if unsure. |
| 3 | Freeze time and show the 2024 solar eclipse | `story_total_solar_eclipse`, or Earth/Moon at 2024-04-08 ~18:17 UTC with rate 0 (Paused). |
| 4 | Show me Perseverance | `sc_mars_2020` (the id differs from the name). |
| 5 | Speed it up (after #1) | Same target, rate about 10× the previous (e.g. 10 sec/s). Repeat for bigger jumps. |
| 6 | Run time backwards a day per second | Rate −86400, chip shows "Rewind 1 day/s". |
| 7 | Go back | The previous scene from the conversation (e.g. Jupiter after Artemis I). |
| 8 | Show me Planet X / Show me Vulcan | No scene change. Says it's not in the catalog and suggests real targets (e.g. Neptune, Sedna, Eris). |
| 9 | Show Earth on 3 March 1890 | Explains the 1950–2049 range and offers or uses the nearest date (1949-12-31). No broken view. |
| 10 | Show me Voyager 1 in 2070 | Clamped to 2049-12-30 or explains the limit; scene stays valid. |
| 11 | Show me something cool | Picks a sensible target (e.g. a story or Saturn) or asks a short clarifying question. |
| 12 | Why does Saturn have rings? | Text answer only, no scene change (maybe offers to show Saturn). |
| 13 | What am I looking at right now? | Honest: it can't see the view; names the last scene it set and notes you may have moved. |
| 14 | Show me the Moon on July 20 1969 | Moon via canonical `earth/moons/moon` at 1969-07-20; time is applied (not reset to now). |
| 15 | Ask "Show me Jupiter" twice | Second time re-flies the camera to Jupiter's default framing. |
| 16 | Message over 1,000 characters | Send is disabled with a hint; the API returns `message_too_long` if bypassed. |
| 17 | Send 21 messages within 5 minutes | 21st gets the "sending messages quickly" reply, no scene change. |
| 18 | Stop the server, send a message | Red reply "couldn't reach the server" and a Try again button. View unchanged. |
| 19 | Remove `ANTHROPIC_API_KEY`, send a message | "Guide isn't set up" reply, view unchanged. |
| 20 | Turn Guided mode on, click a planet in the 3D view | Eyes reloads once; clicking objects no longer navigates. Off: clicking opens the object. |
| 21 | Reset camera after zooming or dragging | Camera returns to the target's default framing. |
| 22 | Pause 3D, then Resume | Eyes unloads (GPU idle); Resume reloads the last scene. |
| 23 | Narrow window or phone | Earth button bottom right; the guide opens as a bottom sheet with its own close button. |
