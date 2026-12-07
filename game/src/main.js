// Harbor Lights FC vs Mountain Foxes — entry point.
// Owns the animation loop, wires input to the match, and publishes the
// debug hook the headless test reads (window.__soccer).
//
// ?seed=N fixes the match randomness. ?shot=title|play|goal|fulltime (with
// &seed=N) stages that scene instead of running the loop, paints it, and
// sets window.__shotReady so a screenshot driver knows the frame is ready.
import { ballOwner, createMatch, debug, startMatch, stepMatch } from './match.js';
import {
  PHASE_FULLTIME, PHASE_GOAL, PHASE_PAUSED, PHASE_PLAY, PHASE_TITLE,
} from './match.js';
import { render } from './render.js';
import { stageShot } from './shots.js';
import { input } from './input.js';
import {
  ensureAudio, isMuted, playClick, setMuted,
} from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || '1') || 1;
const shotName = params.get('shot');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  canvas.width = 1280;
  canvas.height = 720;
  canvas.style.width = `${Math.floor(1280 * scale)}px`;
  canvas.style.height = `${Math.floor(720 * scale)}px`;
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

let match = createMatch(seed);
let buttons = [];
let lastHuman = null;

// The test driver reads the live state through this hook, and stages goals
// and the final whistle through `debug` without playing a whole match.
window.__soccer = {
  get match() { return match; },
  get phase() { return match.phase; },
  get score() { return { home: match.homeScore, away: match.awayScore }; },
  get clock() { return match.clock; },
  get ball() { return match.ball; },
  get controlled() { return match.players[match.controlledIndex]; },
  get owner() {
    const o = ballOwner(match);
    return o ? { team: o.team, number: o.number } : null;
  },
  get players() { return match.players; },
  get buttons() { return buttons; },
  get lastHuman() { return lastHuman; },
  get lastShoot() { return match.lastShoot || null; },
  debug: {
    setClock: (s) => debug.setClock(match, s),
    forceGoal: (team) => debug.forceGoal(match, team),
    placeBallAt: (x, y) => debug.placeBallAt(match, x, y),
    teleportControlled: (x, y) => debug.teleportControlled(match, x, y),
  },
};

function toggleMute() {
  ensureAudio();
  setMuted(!isMuted());
}

function clickButton(id) {
  if (id === 'mute' || id === 'mute-corner') {
    toggleMute();
    return;
  }
  if (id === 'start') {
    ensureAudio();
    playClick();
    startMatch(match);
    return;
  }
  if (id === 'resume') {
    match.phase = match.phaseBeforePause;
    playClick();
    return;
  }
  if (id === 'restart') {
    ensureAudio();
    playClick();
    startMatch(match);
    return;
  }
  if (id === 'title') {
    playClick();
    match = createMatch(seed);
    return;
  }
}

function handleInput() {
  if (input.consumePressed('mute')) toggleMute();
  const click = input.consumeClick();
  if (click) {
    for (const b of buttons) {
      if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
        clickButton(b.id);
        return;
      }
    }
  }
  if (match.phase === PHASE_PLAY) {
    if (input.consumePressed('pause')) {
      match.phaseBeforePause = PHASE_PLAY;
      match.phase = PHASE_PAUSED;
    }
  } else if (match.phase === PHASE_PAUSED) {
    if (input.consumePressed('pause')) match.phase = match.phaseBeforePause;
  }
  if (match.phase === PHASE_TITLE && input.consumePressed('confirm')) {
    ensureAudio();
    startMatch(match);
  }
  if (match.phase === PHASE_FULLTIME && input.consumePressed('confirm')) {
    startMatch(match);
  }
  if (input.consumePressed('restart') && match.phase !== PHASE_TITLE) {
    startMatch(match);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleInput();
  const human = {
    move: input.moveVector(),
    sprint: input.held('sprint'),
    shoot: input.consumePressed('shoot'),
    pass: input.consumePressed('pass'),
  };
  lastHuman = human;
  if (input.consumePressed('switch')) {
    // Hand control to the next home outfield shirt.
    const home = match.players.filter((p) => p.team === 'home' && p.role !== 'GK');
    const current = home.indexOf(match.players[match.controlledIndex]);
    match.controlledIndex = match.players.indexOf(home[(current + 1) % home.length]);
  }
  if (match.phase === PHASE_PLAY || match.phase === PHASE_GOAL) {
    stepMatch(match, dt, human);
  }
  buttons = render(ctx, match, input.mouse);
  requestAnimationFrame(frame);
}

if (shotName) {
  // Screenshot mode: stage the scene, paint it twice, and signal readiness.
  const staged = stageShot(shotName, seed);
  match = staged.match;
  buttons = render(ctx, match, input.mouse);
  buttons = render(ctx, match, input.mouse);
  window.__shotReady = true;
} else {
  input.attach(canvas, ensureAudio);
  requestAnimationFrame(frame);
}
