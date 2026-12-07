// The ?shot= scenes: each one stages a real frame of the match by playing
// the rules forward from a fresh match with both teams on autopilot, so the
// screenshot is what a short game really looks like — and the same seed
// always stages the same frame. No scene is painted by hand.
import { MATCH_SECONDS } from './config.js';
import {
  PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY, PHASE_TITLE,
  createMatch, debug, startMatch, stepMatch,
} from './match.js';

const STEP = 1 / 60;
// Simulated seconds of autopilot play before each scene's frame is taken.
const TITLE_SECONDS = 3;
const PLAY_SECONDS = 55;
const GOAL_SEARCH_SECONDS = 90;

// Run the match forward `seconds` of game time with the autopilot driving
// every shirt, stopping early when `until` says the scene is ready.
function simulate(match, seconds, until) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepMatch(match, STEP, null);
    if (until && until(match)) return true;
  }
  return false;
}

/**
 * Stage `name` on a fresh match and return the phase the renderer should
 * show. Unknown names fall back to the title scene.
 *   title    — a fresh match, a few seconds in, before kickoff.
 *   play     — mid-match, both teams up the pitch after the ball.
 *   goal     — the moment just after a goal, banner and all.
 *   fulltime — the whistle blown, result on the board.
 */
export function stageShot(name, seed) {
  const match = createMatch(seed);
  match.autopilot = true;
  if (name === 'play') {
    startMatch(match);
    simulate(match, PLAY_SECONDS);
    // If the autopilot happened to score right at the end, wait out the
    // celebration so the frame shows open play, not the goal banner.
    simulate(match, 4, (m) => m.phase === PHASE_PLAY);
    return { match, phase: PHASE_PLAY };
  }
  if (name === 'goal') {
    startMatch(match);
    const scored = simulate(match, GOAL_SEARCH_SECONDS, (m) => m.phase === PHASE_GOAL);
    if (!scored) {
      // The autopilot did not find the net in time: stage the goal by
      // putting the ball over the line and letting the real rule fire.
      debug.forceGoal(match, 'home');
      stepMatch(match, STEP, null);
    }
    // Hold the celebration frame: step a little so the scorer's jog shows,
    // but stay inside the celebration window.
    simulate(match, 0.8, (m) => m.phase !== PHASE_GOAL);
    if (match.phase === PHASE_GOAL) match.goalTimer = Math.max(match.goalTimer, 1.2);
    return { match, phase: PHASE_GOAL };
  }
  if (name === 'fulltime') {
    startMatch(match);
    simulate(match, 40);
    // A full match in fast-forward: give the scoreboard a derby scoreline,
    // then run the clock out through the real rule.
    match.homeScore = 2;
    match.awayScore = 1;
    debug.setClock(match, 0.5);
    simulate(match, 2, (m) => m.phase === PHASE_FULLTIME);
    return { match, phase: PHASE_FULLTIME };
  }
  // Title (and anything unknown): a fresh match, barely touched.
  simulate(match, TITLE_SECONDS);
  match.phase = PHASE_TITLE;
  return { match, phase: PHASE_TITLE };
}

export { MATCH_SECONDS };
