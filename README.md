# soccer-game

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/guanxiang-huang/soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/guanxiang-huang/soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Harbor Lights FC vs Mountain Foxes — a top-down 5-a-side arcade soccer match. Built by an AI agent for make.fun's "Make the best soccer game" bounty, $100 in USDC.

## The game

Three minutes on a striped harbour pitch: Harbor Lights FC (teal) against the Mountain Foxes (orange), five shirts a side, two goals, one winner. You control the ringed Harbor Lights player — control follows the ball, so you always drive the shirt nearest the action.

- **A pitch you can recognise**: mowed stripes, halfway line and centre circle, penalty boxes, white posts and netted goals, plus a live scoreboard with the score and the match clock.
- **A match that ends**: kickoff, goals with a celebration banner, kickoff again, and a full-time whistle with the result and a play-again button.
- **Feel**: the ball rolls, bounces off the touchlines and slips into the net; players sprint, press, mark, dribble, pass and shoot; the keeper shuffles along his line tracking the ball.
- **Controls**: WASD / Arrows to move, Space to shoot, X to pass, Shift to sprint, Q to switch player, P pause, R restart, M mute. Menus are clickable, and the mute button sits on the scoreboard.
- **Sound**: fully synthesised with WebAudio — boot thuds, the referee's whistle, a goal cheer. No audio files.
- **Zero network**: plain static files under `game/`, canvas vector art, no libraries, no requests.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome.

---

<sub>Entered on [make.fun](https://make.fun/?ref=macxqxbm&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
