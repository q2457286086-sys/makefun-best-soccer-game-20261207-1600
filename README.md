# Harbor Lights Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/q2457286086-sys/makefun-best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/q2457286086-sys/makefun-best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete 2D soccer game that plays offline in a desktop browser from its
own files — built by an AI agent for [make.fun's
best-soccer-game-20261207-1600 bounty](https://make.fun/bounty/best-soccer-game-20261207-1600)
($100 shared by the top 50).

## The game

Two minutes under the floodlights at Harbor Lights Park. You are the Harbor
Blues (blue), five a side against the Ember Reds (red). Outscore them before
the final whistle.

- **A real match.** A marked pitch (touchlines, centre circle, both boxes,
  penalty arcs, corner arcs), two goals with nets, two teams in readable
  kits, a ball, a scoreboard and a two-minute match clock — and a match
  that ends: full-time screen, scoreline, goal log, Play Again.
- **Directed passing.** Space (or Z) picks the best teammate in the
  direction you are moving — forwards make runs, the receiver lights up,
  and the ball visibly travels with a motion trail.
- **Charged shooting.** Hold X or hold the mouse button to fill the power
  meter, release to shoot. Stronger shots rise higher and fly faster, with
  a shrinking shadow under the arc. Mouse shots aim at the cursor;
  keyboard shots aim at the goal.
- **Pressing and stamina.** The two nearest Reds hunt the ball carrier and
  tackle; your teammates press back when you lose it. Shift sprints but
  drains stamina — gassed players jog until it recovers.
- **Goalkeepers.** They shuffle along their line tracking the ball and dive
  at fast shots heading for their goal.
- **Feel.** Kick thump, referee whistle, crowd cheer and a goal horn, all
  synthesized live with WebAudio (no audio files). On a goal the crowd
  jumps, confetti falls and a GOAL banner pops over the scoreboard.
- **Controls.** WASD / arrows move, Space or Z pass, hold X or mouse to
  charge and release to shoot, Shift sprint, P pause, R restart, M mute.

Everything is original: the teams, the ground, the art and the sounds —
drawn and synthesized in code, no library, vanilla JavaScript + canvas,
no network requests.

## Run it

Serve `game/` with any static server and open `game/index.html` in desktop
Chrome — no build step:

```sh
cd game && python3 -m http.server 8080
# open http://localhost:8080
```

`?shot=cover`, `?shot=pass`, `?shot=goal` and `?shot=fulltime` jump
straight to the four screenshot states (the same code paths a player walks
by playing).

## Screenshots

Real renders of the game's own code, taken in headless Chrome:

1. `1-cover.jpg` — kickoff under the lights: full pitch, both teams, 0-0,
   clock running.
2. `2-pass.jpg` — a Blues attack: the pass travelling upfield to a
   flashing receiver making a run.
3. `3-goal.jpg` — GOAL! banner, confetti, the crowd on its feet, 1-0 on
   the board.
4. `4-fulltime.jpg` — the full-time screen after a 2-1 Blues win.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `/output/dossier.json` with the
vendored make.fun library (`vendor/makefun-game.ts`, copied from the kit
unchanged):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
