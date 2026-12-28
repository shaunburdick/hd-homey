# Programme Guide (Now/Next)

HD Homey shows what is on now and what is next for each channel, right on the
channel lists you already use — no separate guide page to learn.

## Where the guide lines appear

- **Web channel lists** — each tuner page's channel cards show the current
  programme on the first line, a progress bar through it, and the next
  programme underneath.
- **Web favourites home** — favourited channel tiles show the same now/next
  lines.
- **Android channel list** — phone and TV channel rows show the current
  programme title, a progress bar, and the next programme title.

Channels with no guide match simply show no guide lines; the channel number,
name, and watch action are unchanged.

## How it loads

Channel lists render immediately. Guide data loads afterwards from a deferred
endpoint (`GET /api/guide/now-next`, authenticated like the channel pages),
so opening a list never waits on SiliconDust.

The server fetches listings live from the SiliconDust Guide API on demand —
nothing is stored in the HD Homey database and there is no background
collection job. Responses are cached in layers: about 30 minutes in server
memory and about 10 minutes in your browser (both are tunable constants in
`apps/web/src/lib/guide/server.ts`).

Progress through the current programme and the rollover to the next programme
are computed locally from the supplied start/stop times, so the lines update
at programme boundaries without a new request. Once both supplied programmes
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

## Scope of this first slice

This covers now/next lines only. A full programme grid, listings beyond
now/next, search, and recording/DVR are not included.
