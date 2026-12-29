# Air Strings

A musical instrument you play in the air. Your webcam follows your hands: pinch
with both, pull a glowing string out of nothing, and flick it to play. The length
of the string sets the note.

## Run it

You need a webcam, a recent Chrome or Edge, and an internet connection (the hand
tracker, about 20 MB, is downloaded from a CDN). There is nothing to install.

Double-click `index.html`, or serve the folder so the browser remembers the camera permission:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000> and click **Start camera**.

To put it online, upload this folder to any static host with https, for example by
dropping it on <https://app.netlify.com/drop>. There is no build step.
The camera video is processed in the browser and is never uploaded.

## Play it

| Do this | To |
| --- | --- |
| Pinch thumb and index finger on both hands, pull apart, let go | make a string |
| Flick a finger across it (faster is louder and brighter) | play it |
| Hold one end and flick with the other hand | change the note while you play |
| Pinch an end | move or stretch the string |
| Pinch the middle and pull | bend the note, letting go plucks it |
| Push both ends together | delete the string |

No camera? **Use mouse or touch**: drag to draw a string, sweep across it to play.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| H | harp layout | L | record loop, play, add layer |
| G | chord to strum | K | delete loop |
| S | constellation, press again for the next | R | save a video with sound |
| Z | remove last string | C | clear all strings |

The constellations (Orion, Big Dipper, Cassiopeia, Cygnus) are drawn from real star
positions, so each one has its own set of notes. Strong flicks set off shooting
stars. Turn the scenery off with **Settings > Space effects**.

If tracking is jumpy, add light in front of you and sit so both hands fit in the picture.

## Code

| File | Job |
| --- | --- |
| `js/music.js` | scales, and string length to note |
| `js/engine.js` | gestures, strings, plucks. Thresholds are in `CFG` at the top |
| `js/audio.js` | the instruments, computed live, with reverb and echo |
| `js/loop.js` | loop recorder |
| `js/space.js` | constellations, starry sky, planet, rocket |
| `js/logo.js` | the Lab of Future logo |
| `js/tracker.js` | camera and MediaPipe hand tracking |
| `js/main.js` | drawing and controls |

Tests need Node 20 or newer: run `node --test` in this folder.
