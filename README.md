# Focus Nook

A tiny friend who knits while you focus. Set a timer, put your phone down, and
**Purl** knits until the time is up. The yarn you earn furnishes a little pixel
room: 77 items across 13 spots, from wallpapers and windows to a cat bed and a
fire basket.

It is a free, standalone web app in the spirit of Focus Friend. Everything in it
is unlocked by playing, and nothing is for sale.

website: https://focus.mydietlog.com/

## Run it LOCALLY:

- **Quickest:** double-click `index.html`. It opens straight from the folder.
- **With a link:** run `python tools\serve.py` and open http://127.0.0.1:8770.
  This server also stops the browser caching files, so edits show on refresh.

To use it on a phone, put the folder on any static host (it is plain files) and
open the site once. Then add it to the Home Screen. It then runs full screen and
keeps working offline.

## How a session works

1. Type what you are working on and pick a length, 5 to 120 minutes.
2. Start. Purl knits, and the piece grows with the timer.
3. Put the phone down. The ball of yarn in the basket shrinks as time runs out.
4. Come back at the end to collect the yarn.

| Rule | Detail |
| --- | --- |
| Yarn | 10 per minute |
| Unbroken session | No coming back before the end: 25% more yarn and 1 golden yarn |
| Peek | Coming back more than 3 seconds after leaving. The knitting carries on, the golden yarn is gone |
| End early | Keeps half the yarn for the minutes done, and the buddy is sad. Settings offer "keep none" and "keep it all" |
| Streak | One completed session a day. Milestones at 3, 7, 14, 30, 60 and 100 days pay golden yarn |
| Daily goal | Reaching it pays 1 golden yarn |
| Scarf | The buddy's scarf grows a stripe for each day in a row |
| Breaks | Offered after sessions of 15 minutes or more, long ones every fourth session |

Golden yarn buys the special items, which is what the paid tier sells elsewhere.

The web has no way to block other apps. The distraction list in Settings is used
in the buddy's message when you come back early.

## What is in the box

- **Buddy:** 9 looks, all free. Name it what you like.
- **Room:** 13 spots to decorate. Tap a spot in the picture, or use the chips.
- **Living room:** the window shows the real sky for the time of day, the wall
  clock keeps real time, the cat sleeps, the fish swims, the fire flickers.
- **Sound:** rain, fireplace, forest, cafe, crickets and a generated lo-fi radio,
  all made in the browser. No recordings. On iPhone a soundscape asks the phone
  to treat it as media playback, so the Ring/Silent switch leaves it alone.
- **Stats:** streak, hours, unbroken count, a week chart, recent sessions.
- **Dark mode:** Settings → Appearance follows the device, or stays light or
  dark. In dark, the nook is shown by lamplight.
- **Profiles:** tap `+ Add` at the top and type a name to create an individual
  profile with its own buddy, nook, streak and yarn.
- **Sync:** optional free Supabase sync keeps everyone's profiles in sync across
  phones and computers.
- **Saves** on the device even offline. Backup and restore from Settings.
- **Desktop extra:** a "Float on top" button opens a small window with the buddy
  and the clock, in Chrome and Edge.

## Sync across devices (Supabase)

1. Create a free project at https://supabase.com (or use an existing project;
   the `focus_profiles` table stays separate from any other tables).
2. Open the **SQL Editor** and run `supabase/schema.sql`.
3. In **Project Settings → API**, copy the **Project URL** and **anon public** key.
4. Open Focus Nook on each phone or computer, go to **Settings → Shared database**,
   paste both values, and tap **Connect**.

## Deploy on Cloudflare Workers

This folder includes `wrangler.jsonc` and `.assetsignore` for an assets-only
Cloudflare Worker with no build step:

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Import a repository**
   and choose `Surya-Bansal/focus`.
2. Leave the build command blank and use `npx wrangler deploy` as the deploy command.
3. Open the new Worker's **Settings → Domains & Routes → Add → Custom Domain**
   and add `focus.mydietlog.com`.

## Try things without touching your save

Add these to the address:

- `?demo=1` two sample profiles (`Surya` and `Sahi`) with furnished nooks and history
- `?fresh=1` a clean start
- `?selftest=1` runs the 86 rule, profile, sync and sound checks and prints them

Demo and fresh modes leave local storage and the database untouched.

## Files

```
index.html          the page
css/style.css       layout and colours
js/raster.js        pixel drawing tools
js/buddy.js         the buddy: looks, faces, poses
js/items.js         the furniture catalogue
js/scene.js         paints the room and the buddy
js/core.js          the rules of a session
js/store.js         local profiles and Supabase sync
js/audio.js         soundscapes and effects
js/pip.js           the floating window
js/app.js           the screens
js/selftest.js      the 86 rule, profile, sync and sound checks
supabase/schema.sql Supabase table, RLS policy and grants
wrangler.jsonc      Cloudflare Workers static-assets config
.assetsignore       excludes dev, tools, docs and local config from deploys
sw.js, manifest.json, icons/   installing and offline
tools/serve.py      preview server
tools/make_icons.py draws the icons
dev/                contact sheets for checking the art
```

## Changing things

- **Add furniture:** add an `add(slot, id, name, price, blurb, draw)` line in
  `js/items.js`. Gold items use `{ gold: n }` as the price.
- **Add a look:** add a line to `SKINS` in `js/buddy.js`.
- **After editing a file:** raise `?v=1` to `?v=2` on that file in `index.html`
  so browsers fetch the new copy.
- **Deploy:** upload the folder as it is. No build step.

## Notes

- All art, sound and code here are original. The idea follows Focus Friend by
  Hank Green and Honey B Games, whose app this is a free homage to.
- "Float on top" follows the standard browser interface for that window, and it
  has not been tried in a normal desktop browser yet. The app shows a message if
  the browser refuses.
- The end-of-session alert depends on the browser and platform. On iPhone it
  needs the app to be added to the Home Screen first, and may still be silent.
- Sound is checked by measurement: the self-test confirms that every soundscape
  reaches the output at a set level. How it sounds by ear, and playing with the
  screen off, have not been tried on a phone.
