# Program Guide (Now/Next)

HD Homey shows what is on now and what is next for each channel, right on the
channel lists you already use — no separate guide page to learn. Opening a
channel page or the Android TV player adds richer detail for that one channel.

## Where the guide lines appear

- **Web channel lists** — each tuner page's channel cards show the current
  program on the first line, a progress bar through it, and the next
  program underneath.
- **Web favorites home** — favorited channel tiles show the same now/next
  lines.
- **Android channel list** — phone and TV channel rows show the current
  program title, a progress bar, and the next program title.
- **Web channel page** — a guide panel above the Channel Information and
  Stream URL cards shows the current program in detail: poster, episode
  number and title, synopsis, genre, start–stop times, and progress, plus an
  "Up next tonight" list for that channel.
- **Android TV player** — while the player controls are shown, a text guide
  sheet over the video shows the same rich detail (no poster) and the next
  program. The sheet hides with the controls.

Channels with no guide match simply show no guide lines or panel; the channel
number, name, and watch action are unchanged.

## Poster artwork and the tonight list

When the guide supplies a program poster, the web channel page shows it. If
the poster is missing or will not load, the panel shows a designed placeholder
with the program title instead — never a broken image.

The "Up next tonight" list shows at most the next 5 programs for that channel
that start tonight, in order, beginning with the immediate next program.
Programs starting after tonight are not listed.

## How it loads

Channel lists render immediately. Guide data loads afterwards from a deferred
endpoint (`GET /api/guide/now-next`, authenticated like the channel pages),
so opening a list never waits on SiliconDust.

The server fetches listings live from the SiliconDust Guide API on demand —
nothing is stored in the HD Homey database and there is no background
collection job. Responses are cached in layers: about 30 minutes in server
memory and about 10 minutes in your browser (both are tunable constants in
`apps/web/src/lib/guide/server.ts`).

Progress through the current program and the rollover to the next program
are computed locally from the supplied start/stop times, so the lines update
at program boundaries without a new request. Once both supplied programs
have ended, the lines disappear until the next page load.

## When guide data is unavailable

If the tuner or SiliconDust's cloud cannot be reached, or a channel has no
guide entry, that channel shows no guide lines and the list remains fully
usable. Tapping a channel watches it exactly as before.

Guide data covers the free SiliconDust window (roughly today and tomorrow);
no HDHomeRun DVR subscription is required for the now/next lines.

::: warning Requires a reachable tuner
The server reads the tuner's `DeviceAuth` value on each guide fetch and uses
it only server-side — it is never sent to browsers or the Android app. If no
configured tuner is reachable, no guide lines are shown.
:::

## Scope

This covers now/next lines, the single-channel detail panel, and the player
sheet. A full program grid, a timeline strip, listings beyond tonight on the
detail page, search, and recording/DVR are not included.
