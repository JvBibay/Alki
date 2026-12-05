# Live sky: prompts for real photos and video

The live sky behind Alki can use real photos (and optional short videos) instead of the drawn sky. The app would fade
between them by the phone's clock. Every shot must be the **same scene from the same camera position**, so the fade
between times of day looks like one place as the day goes by.

## Master prompt (put this at the start of every prompt)

```
Photorealistic wide landscape photograph, shot on a full-frame camera, 24mm lens, tripod, fixed camera position.
Tropical Philippines coastline at the edge of the sea: calm ocean in the lower third, a distant island and soft green hills
on the horizon, a few coconut palm silhouettes at the far left edge only. The right half of the frame stays open sky and
sea with nothing in it. No people, no boats, no buildings, no birds, no text, no logos, no watermark.
Horizon placed at 62% from the top. Natural color, realistic haze and atmospheric depth, subtle film grain, high dynamic range, 16:5 ultra-wide crop.
```

## One line per time of day (add after the master prompt)

```
1. night:       Time: 1 AM, clear night sky full of stars, faint Milky Way, bright full moon upper right, moonlight on the water.
2. predawn:     Time: 5:15 AM, first light, deep blue sky fading to a thin pink glow at the horizon, a few stars still visible.
3. sunrise:     Time: 6:00 AM, sun just rising at the horizon on the right, orange and pink sky, long soft reflections on calm water.
4. morning:     Time: 9 AM, clear light-blue sky, low warm sun, a few thin white clouds, bright clean light.
5. midday:      Time: 12:30 PM, deep blue sky, sun high and out of frame, small bright cumulus clouds, strong overhead light, sharp blue-green sea.
6. afternoon:   Time: 3:30 PM, softer blue sky, warm golden light, larger white and pale-gold clouds building.
7. sunset:      Time: 5:50 PM, sun setting on the horizon at the right, glowing orange sky, pink and purple clouds lit from below, golden water reflection.
8. dusk:        Time: 6:30 PM, blue hour, deep purple and indigo sky, a thin orange line on the horizon, first stars and a faint crescent moon.
```

## Video (optional)

Do not generate video from text alone, or each clip will look like a different place.

1. Generate the 8 still images first and pick the ones that match best.
2. Turn each still into a video with an image-to-video tool, using this prompt:

```
Seamless loop, 6 seconds. Fixed camera, no movement. Only natural motion: clouds drifting slowly, gentle ripples on the water,
stars twinkling softly, palm leaves swaying slightly. No cuts, no zoom, no new objects appearing.
```

## What to deliver

| What | Spec |
|---|---|
| Images | 8 files, 2400 x 750 px, WebP at quality 80, each under 150 KB |
| Image names | `night.webp`, `predawn.webp`, `sunrise.webp`, `morning.webp`, `midday.webp`, `afternoon.webp`, `sunset.webp`, `dusk.webp` |
| Videos (optional) | Same names with `.mp4`, 1280 x 400 px, no sound, each under about 1 MB, seamless loop |
| Where to put them | `public/sky/` |
| Rights | Use a tool whose licence allows commercial use (matters if plans are paid) |

## How the app will use them

The same 24-hour timing as the drawn sky (see `lib/daylight.ts`): night, first light, sunrise, morning, midday,
afternoon, sunset, dusk. It fades from one photo to the next by the phone's clock. The drawn sky stays as the fallback
while the photos load or when there is no connection. Nothing is wired up until the files exist.
