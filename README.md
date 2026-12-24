# SpaceJumper

A 2D portal platformer about a baby dragon who breathes portals. Open `index.html` in a browser. There is nothing to install.

| Key | Action |
|---|---|
| A / D or arrows | move |
| Space / W / Up | jump |
| Left click, right click | breathe the blue or orange portal |
| E | pick up or put down the egg |
| R | restart the level |

- `src/core.js`: levels, physics and portals, with no browser code
- `src/art.js`: drawing
- `src/main.js`: input, sound, rendering, page
- `tests/play.test.js`: a script that plays every level to the end. Run it with `node --test`.

To add a level, append to `LEVELS` in `src/core.js` and give it a play-through in the tests.
