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

Online duels and brawls work only on the hosted claude.ai page, for signed-in people it is shared with. Everyone opens it, chooses Online and the same mode, and searches. A brawl starts at four players, or earlier with CPUs in the empty places; a CPU also takes over for anyone who drops out. One browser hosts the real fight, and the others play ahead and correct themselves. If the host leaves, the fight ends. Keep the tab in front: a hidden tab stops, and after 9 seconds you count as gone.

- `src/core.js`: dragons, maps, fighting rules and portals, with no browser code
- `src/ai.js`: CPU rivals
- `src/net.js`: online play: state messages, prediction, finding a rival
- `src/art.js`: drawing
- `src/main.js`: input, sound, effects, page
- `tests/arena.test.js`: simulated fights, including a balance check. Run with `node --test`.
- `tests/net.test.js`: online fights over a simulated bad connection
