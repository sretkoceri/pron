# Chalk Shorts

Vertical (1080x1920) one-take chalkboard films, made entirely in code: picture and sound, no stock assets.
Every episode starts as handwriting on a classroom blackboard, turns into a world, and ends back on the board so the Short loops.

| | |
|---|---|
| `engine/chalk.js` | handwriting, chalk strokes, chalk-shaded 3D, dust |
| `engine/stage.js` | classroom, flooded floor, deep water, chalk stick, eraser, motion blur and film finish |
| `episodes/<name>/` | one film: its script, camera path and models |
| `render.mjs` | renders frames in headless Chromium and encodes the MP4 |
| `audio.py` | synthesises the soundtrack from the episode's own timing (needs `numpy`, `scipy`) |

## Make a film

```sh
npm install
AUDIO_ONLY=1 node chalk-shorts/render.mjs ocean-depth     # export timing
python chalk-shorts/audio.py chalk-shorts/out/ocean-depth.audio.json chalk-shorts/out/ocean-depth.wav
JOBS=4 node chalk-shorts/render.mjs ocean-depth           # -> chalk-shorts/out/ocean-depth.mp4
```

Check frames quickly with `STILLS=2,9,25 SHEET=/tmp/sheet.jpg W=540 H=960 node chalk-shorts/render.mjs ocean-depth`.
Rendered frames are reused; delete `out/frames` (or set `FORCE=1`) after changing an episode.

`audio.py` currently holds the ocean film's score, so a new episode needs its own chords and effects.
The first film was inspired by a chalkboard film posted by @Avenoxai; script, scenes, models, code and sound here are original.

Lettering: EMS Tech (Sheldon B. Michaels, SVG conversion by Windell H. Oskay), derived from Architects Daughter by
Kimberly Geswein, SIL Open Font License 1.1. `fonts/ems-tech.json` is a converted copy with a redrawn "1".
