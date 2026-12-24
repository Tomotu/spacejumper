# SpaceJumper

A top-down dragon arena brawler with portals. Open `index.html` in a browser. There is nothing to install.

| | Player 1 | Player 2 (same screen) |
|---|---|---|
| Move | WASD | Arrows, or left stick |
| Aim | mouse | automatic, or right stick |
| Attack | left click | Enter, or right trigger |
| Portal | right click | `/`, or left trigger |
| Super | E | `.`, or right bumper |
| Dash | Space | Right Shift, or A |

Duels are first to three rounds. Brawls are four dragons, first to six knockouts. Shots that go through a portal hit 35% harder.

- `src/core.js`: dragons, maps, fighting rules and portals, with no browser code
- `src/ai.js`: CPU rivals
- `src/art.js`: drawing
- `src/main.js`: input, sound, effects, page
- `tests/arena.test.js`: simulated fights, including a balance check. Run with `node --test`.
