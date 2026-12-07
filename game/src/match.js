// The match itself: players, ball, rules, and both teams' simple AI.
// Everything here is plain numbers — no drawing, no sound — so the same
// state can be stepped by the live loop and by the screenshot stager.
import {
  AWAY, BALL, GOAL_CELEBRATION_SECONDS, HOME, MATCH_SECONDS, PITCH,
  PITCH_CENTER_X, PITCH_CENTER_Y, PLAYER, formationSpots, mulberry32,
} from './config.js';
import { playGoal, playKick, playWhistle } from './audio.js';

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';
export const PHASE_PAUSED = 'paused';

// A player is a shirt on the pitch: position, velocity, team, role, number,
// and which way they are facing (used for passes and shots).
function makePlayer(team, spot, number) {
  return {
    team: team.id,
    role: spot.role,
    number,
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    faceX: team.attackDir,
    faceY: 0,
    homeX: spot.x,
    homeY: spot.y,
    // AI decision cooldown, so a player does not re-decide every frame.
    thinkAt: 0,
    // Where the AI is currently running toward.
    targetX: spot.x,
    targetY: spot.y,
  };
}

function makeTeam(team, numbers) {
  return formationSpots(team).map((spot, i) => makePlayer(team, spot, numbers[i]));
}

export function createMatch(seed = 1) {
  const match = {
    phase: PHASE_TITLE,
    phaseBeforePause: PHASE_PLAY,
    seed,
    rng: mulberry32(seed),
    clock: MATCH_SECONDS,
    homeScore: 0,
    awayScore: 0,
    goalTimer: 0,
    lastGoalTeam: null,
    // The team that kicks off next, and who scored last for the banner.
    kickoffTeam: HOME.id,
    scorerName: '',
    elapsed: 0,
    players: [...makeTeam(HOME, [1, 4, 5, 9, 10]), ...makeTeam(AWAY, [1, 2, 3, 7, 11])],
    ball: { x: PITCH_CENTER_X, y: PITCH_CENTER_Y, vx: 0, vy: 0, lastTouch: null },
    // The player currently dribbling the ball (see ballOwner); null when it
    // is loose or flying.
    owner: null,
    // The home player the human drives; the AI drives everyone else.
    controlledIndex: 3, // shirt 9, the home striker
    // True while the ?shot= stager owns the players (both teams AI-driven).
    autopilot: false,
    // Latest one-line event for the banner ("GOAL! Harbor Lights 1 - 0").
    banner: '',
    bannerTimer: 0,
  };
  return match;
}

function teamOf(match, teamId) {
  return match.players.filter((p) => p.team === teamId);
}
function otherTeamId(teamId) {
  return teamId === HOME.id ? AWAY.id : HOME.id;
}
function goalX(teamId) {
  // The goal a team attacks: home attacks the right-hand goal.
  return teamId === HOME.id ? PITCH.right : PITCH.left;
}
function ownGoalX(teamId) {
  return teamId === HOME.id ? PITCH.left : PITCH.right;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// The player nearest the ball on a team (or either team when teamId is null).
export function nearestToBall(match, teamId = null) {
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (teamId && p.team !== teamId) continue;
    const d = dist(p.x, p.y, match.ball.x, match.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { player: best, distance: bestD };
}

// Who owns the ball right now. Ownership is sticky: the player who has it
// keeps it while it stays at their feet, even at a sprint. A new player can
// only take it once it has slowed down — a shot or a firm pass flies free
// until friction tames it, so it cannot be trapped out of the air by the
// first shirt it passes.
export function ballOwner(match) {
  const b = match.ball;
  const prev = match.owner;
  if (prev) {
    // Still at their feet and still travelling with them: a kicked ball
    // leaves at hundreds of px/s relative to its kicker, so it cannot be
    // re-caught by the same boots a frame later.
    const d = dist(prev.x, prev.y, b.x, b.y);
    const relSpeed = Math.hypot(b.vx - prev.vx, b.vy - prev.vy);
    if (d <= PLAYER.controlRadius + 6 && relSpeed < 150) return prev;
  }
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 300) {
    match.owner = null;
    return null;
  }
  const { player, distance } = nearestToBall(match);
  const owner = distance <= PLAYER.controlRadius ? player : null;
  match.owner = owner;
  return owner;
}

function clampToPitch(p, margin) {
  p.x = Math.min(PITCH.right - margin, Math.max(PITCH.left + margin, p.x));
  p.y = Math.min(PITCH.bottom - margin, Math.max(PITCH.top + margin, p.y));
}

function resetPositions(match, kickoffTeamId) {
  for (const team of [HOME, AWAY]) {
    const spots = formationSpots(team);
    const members = teamOf(match, team.id);
    members.forEach((p, i) => {
      p.x = spots[i].x;
      p.y = spots[i].y;
      p.vx = 0;
      p.vy = 0;
      p.faceX = team.attackDir;
      p.faceY = 0;
      p.homeX = spots[i].x;
      p.homeY = spots[i].y;
      // The kickoff side's striker starts a step behind the ball.
      if (p.team === kickoffTeamId && p.role === 'FW' && i === 3) {
        p.x = PITCH_CENTER_X - team.attackDir * 34;
        p.y = PITCH_CENTER_Y + 14;
      }
    });
  }
  match.ball.x = PITCH_CENTER_X;
  match.ball.y = PITCH_CENTER_Y;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.lastTouch = null;
  match.owner = null;
  match.kickoffTeam = kickoffTeamId;
  // Control returns to the kickoff team's striker.
  const kickoff = teamOf(match, kickoffTeamId);
  match.controlledIndex = match.players.indexOf(kickoff[3]);
}

export function startMatch(match) {
  match.homeScore = 0;
  match.awayScore = 0;
  match.clock = MATCH_SECONDS;
  match.elapsed = 0;
  match.lastGoalTeam = null;
  match.banner = '';
  match.bannerTimer = 0;
  resetPositions(match, HOME.id);
  match.phase = PHASE_PLAY;
  playWhistle();
}

function kickoff(match, teamId) {
  resetPositions(match, teamId);
  match.phase = PHASE_PLAY;
  playWhistle();
}

// --- Ball ---------------------------------------------------------------

function stepBall(match, dt) {
  const b = match.ball;
  const owner = ballOwner(match);
  if (owner) {
    // A controlled ball rides a step ahead of its owner's boots.
    const fx = owner.faceX;
    const fy = owner.faceY;
    const len = Math.hypot(fx, fy) || 1;
    b.x = owner.x + (fx / len) * 20;
    b.y = owner.y + (fy / len) * 20;
    b.vx = owner.vx;
    b.vy = owner.vy;
    b.lastTouch = owner;
    return;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const keep = Math.pow(BALL.friction, dt);
  b.vx *= keep;
  b.vy *= keep;
  if (Math.hypot(b.vx, b.vy) < 4) {
    b.vx = 0;
    b.vy = 0;
  }
  // The ball bounces off the touchlines and the wall behind each goal, but
  // slips through the goal mouth — crossing the line there is a goal, and
  // the net's back wall is the only thing that stops it inside.
  const inMouth = Math.abs(b.y - PITCH_CENTER_Y) <= PITCH.goalHalf;
  if (b.x - BALL.radius < PITCH.left) {
    if (inMouth) {
      if (b.x - BALL.radius < PITCH.left - PITCH.goalDepth) {
        b.x = PITCH.left - PITCH.goalDepth + BALL.radius;
        b.vx = Math.abs(b.vx) * 0.5;
      }
    } else {
      b.x = PITCH.left + BALL.radius;
      b.vx = Math.abs(b.vx) * 0.75;
    }
  }
  if (b.x + BALL.radius > PITCH.right) {
    if (inMouth) {
      if (b.x + BALL.radius > PITCH.right + PITCH.goalDepth) {
        b.x = PITCH.right + PITCH.goalDepth - BALL.radius;
        b.vx = -Math.abs(b.vx) * 0.5;
      }
    } else {
      b.x = PITCH.right - BALL.radius;
      b.vx = -Math.abs(b.vx) * 0.75;
    }
  }
  if (b.y - BALL.radius < PITCH.top) {
    b.y = PITCH.top + BALL.radius;
    b.vy = Math.abs(b.vy) * 0.75;
  }
  if (b.y + BALL.radius > PITCH.bottom) {
    b.y = PITCH.bottom - BALL.radius;
    b.vy = -Math.abs(b.vy) * 0.75;
  }
}

// Nudge a loose ball when a player runs into it — this is dribbling without
// possession: the ball rolls ahead of the runner's feet.
function collidePlayersWithBall(match) {
  const b = match.ball;
  if (ballOwner(match)) return;
  for (const p of match.players) {
    const d = dist(p.x, p.y, b.x, b.y);
    const min = PLAYER.radius + BALL.radius;
    if (d >= min || d === 0) continue;
    const nx = (b.x - p.x) / d;
    const ny = (b.y - p.y) / d;
    b.x = p.x + nx * min;
    b.y = p.y + ny * min;
    if (p.role === 'GK' && Math.hypot(b.vx, b.vy) > 300) {
      // A keeper parries a fast ball: most of its pace dies, and it spills
      // away from the goal instead of dropping at his feet.
      b.vx = b.vx * 0.2 + nx * 260;
      b.vy = b.vy * 0.2 + ny * 260;
      b.lastTouch = p;
      return;
    }
    const push = Math.hypot(p.vx, p.vy) * 0.9 + 60;
    b.vx += nx * push;
    b.vy += ny * push;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > BALL.maxSpeed) {
      b.vx = (b.vx / speed) * BALL.maxSpeed;
      b.vy = (b.vy / speed) * BALL.maxSpeed;
    }
    b.lastTouch = p;
  }
}

// Keep players out of each other's shirts, and inside the pitch.
function separatePlayers(match) {
  const ps = match.players;
  for (let i = 0; i < ps.length; i += 1) {
    for (let j = i + 1; j < ps.length; j += 1) {
      const a = ps[i];
      const b = ps[j];
      const d = dist(a.x, a.y, b.x, b.y);
      const min = PLAYER.radius * 2 - 2;
      if (d >= min || d === 0) continue;
      const nx = (b.x - a.x) / d;
      const ny = (b.y - a.y) / d;
      const push = (min - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
  for (const p of ps) clampToPitch(p, PLAYER.radius);
}

// --- Shooting and passing -----------------------------------------------

function aimAtGoal(teamId, fromX, fromY) {
  const gx = goalX(teamId);
  // Aim at the far post from where the shooter stands, with a little spread
  // so not every shot is identical.
  const targetY = PITCH_CENTER_Y + (fromY > PITCH_CENTER_Y ? -1 : 1) * PITCH.goalHalf * 0.55;
  const dx = gx - fromX;
  const dy = targetY - fromY;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

export function shoot(match, player) {
  if (ballOwner(match) !== player) {
    match.lastShoot = { fired: false, reason: 'not owner' };
    return false;
  }
  match.lastShoot = { fired: true, by: player.number, team: player.team };
  const dir = aimAtGoal(player.team, player.x, player.y);
  match.ball.vx = dir.x * PLAYER.shootPower;
  match.ball.vy = dir.y * PLAYER.shootPower;
  match.ball.x = player.x + dir.x * (PLAYER.radius + BALL.radius + 2);
  match.ball.y = player.y + dir.y * (PLAYER.radius + BALL.radius + 2);
  match.ball.lastTouch = player;
  playKick();
  return true;
}

export function passBall(match, player) {
  if (ballOwner(match) !== player) {
    match.lastPass = { fired: false, reason: 'not owner' };
    return false;
  }
  match.lastPass = { fired: true, by: player.number, team: player.team };
  // The teammate furthest upfield in the direction the player faces; fall
  // back to the nearest teammate if nobody is ahead.
  const mates = teamOf(match, player.team).filter((p) => p !== player);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of mates) {
    const dx = mate.x - player.x;
    const dy = mate.y - player.y;
    const forward = dx * player.faceX + dy * player.faceY;
    const score = forward * 2 - Math.hypot(dx, dy) * 0.4;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  if (!best) return false;
  const dx = best.x - player.x;
  const dy = best.y - player.y;
  const len = Math.hypot(dx, dy) || 1;
  match.ball.vx = (dx / len) * PLAYER.passPower;
  match.ball.vy = (dy / len) * PLAYER.passPower;
  match.ball.x = player.x + (dx / len) * (PLAYER.radius + BALL.radius + 2);
  match.ball.y = player.y + (dy / len) * (PLAYER.radius + BALL.radius + 2);
  match.ball.lastTouch = player;
  playKick();
  return true;
}

// --- Goals and the clock --------------------------------------------------

function checkGoal(match) {
  const b = match.ball;
  const inMouth = Math.abs(b.y - PITCH_CENTER_Y) <= PITCH.goalHalf;
  if (!inMouth) return;
  if (b.x <= PITCH.left - 6) {
    onGoal(match, AWAY.id); // into the left goal: away scores
  } else if (b.x >= PITCH.right + 6) {
    onGoal(match, HOME.id); // into the right goal: home scores
  }
}

function onGoal(match, teamId) {
  if (teamId === HOME.id) match.homeScore += 1;
  else match.awayScore += 1;
  match.lastGoalTeam = teamId;
  match.scorerName = teamId === HOME.id ? HOME.name : AWAY.name;
  match.banner = `GOAL! ${match.scorerName} ${match.homeScore} - ${match.awayScore}`;
  match.bannerTimer = GOAL_CELEBRATION_SECONDS;
  match.goalTimer = GOAL_CELEBRATION_SECONDS;
  match.phase = PHASE_GOAL;
  // Freeze the ball in the back of the net for the celebration frame.
  match.ball.vx = 0;
  match.ball.vy = 0;
  playGoal();
}

function checkFullTime(match) {
  if (match.clock > 0) return;
  match.clock = 0;
  match.phase = PHASE_FULLTIME;
  const winner =
    match.homeScore > match.awayScore ? HOME.name
    : match.awayScore > match.homeScore ? AWAY.name
    : null;
  match.banner = winner ? `${winner} win ${match.homeScore} - ${match.awayScore}!` : `Draw ${match.homeScore} - ${match.awayScore}`;
  match.bannerTimer = 0;
  playWhistle(true);
}

// --- Simple AI ------------------------------------------------------------

// Pick a spot to run to: chase the ball, support the carrier, mark an
// opponent, or hold the formation shape, depending on who has the ball.
function decideTarget(match, p, owner, now) {
  if (now < p.thinkAt) return;
  p.thinkAt = now + 0.25 + match.rng() * 0.2;
  const ball = match.ball;
  const myGoalX = ownGoalX(p.team);
  const attackX = goalX(p.team);
  const isKeeper = p.role === 'GK';
  const myTeamHasIt = owner && owner.team === p.team;
  const nearestMine = nearestToBall(match, p.team).player === p;
  const shiftX = (ball.x - PITCH_CENTER_X) * 0.22;

  if (isKeeper) {
    // Shuffle along the goal line, tracking the ball's height.
    p.targetX = myGoalX + (p.team === HOME.id ? 18 : -18);
    p.targetY = PITCH_CENTER_Y + (ball.y - PITCH_CENTER_Y) * 0.42;
    return;
  }
  if (owner === p) {
    // I have the ball: dribble at the goal, shoot when in range.
    p.targetX = attackX;
    p.targetY = PITCH_CENTER_Y + (ball.y - PITCH_CENTER_Y) * 0.3;
    return;
  }
  if (myTeamHasIt) {
    if (nearestMine) {
      // Closest to the carrier: offer a passing lane upfield.
      p.targetX = p.homeX + shiftX + (attackX - PITCH_CENTER_X) * 0.1;
      p.targetY = p.homeY;
    } else {
      p.targetX = p.homeX + shiftX;
      p.targetY = p.homeY + (ball.y - PITCH_CENTER_Y) * 0.15;
    }
    return;
  }
  // The other team has it (or it is loose): nearest presses, the rest hold a
  // goal-side shape between the ball and our goal.
  if (nearestMine) {
    p.targetX = ball.x;
    p.targetY = ball.y;
  } else {
    p.targetX = p.homeX + shiftX;
    p.targetY = p.homeY + (ball.y - PITCH_CENTER_Y) * 0.2;
    // Stay goal-side of the ball.
    const between = myGoalX + (ball.x - myGoalX) * 0.55;
    p.targetX = p.team === HOME.id ? Math.max(p.targetX, between) : Math.min(p.targetX, between);
  }
}

function stepAIPlayer(match, p, owner, dt, now) {
  decideTarget(match, p, owner, now);
  const dx = p.targetX - p.x;
  const dy = p.targetY - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) {
    p.vx *= 0.8;
    p.vy *= 0.8;
    return;
  }
  // The pressing player sprints; everyone else jogs.
  const pressing = nearestToBall(match, p.team).player === p && !(owner && owner.team === p.team);
  const speed = PLAYER.speed * (pressing ? PLAYER.sprintMultiplier : 0.82);
  p.vx = (dx / d) * speed;
  p.vy = (dy / d) * speed;
  p.faceX = dx / d;
  p.faceY = dy / d;
  // The AI carrier shoots inside the box and passes when a teammate is
  // better placed.
  if (owner === p) {
    const goalDist = Math.abs(goalX(p.team) - p.x);
    if (goalDist < 260 && Math.abs(p.y - PITCH_CENTER_Y) < 150) {
      shoot(match, p);
    } else if (match.rng() < dt * 0.5) {
      passBall(match, p);
    }
  }
}

// --- The human player -----------------------------------------------------

function stepControlled(match, dt, move, sprinting) {
  const p = match.players[match.controlledIndex];
  if (!p) return;
  const speed = PLAYER.speed * (sprinting ? PLAYER.sprintMultiplier : 1);
  p.vx = move.x * speed;
  p.vy = move.y * speed;
  if (move.x !== 0 || move.y !== 0) {
    p.faceX = move.x;
    p.faceY = move.y;
  }
}

// When the ball changes hands, control follows it: the human always drives
// the home player closest to the ball — but control is sticky, so the shirt
// under the human's fingers does not jump around while the ball is loose.
// It switches only when a teammate actually takes the ball, or when another
// home shirt is far closer to a loose ball than the current one.
function refreshControl(match) {
  const controlled = match.players[match.controlledIndex];
  const owner = ballOwner(match);
  if (owner && owner.team === HOME.id && owner !== controlled) {
    match.controlledIndex = match.players.indexOf(owner);
    return;
  }
  if (!owner && controlled) {
    const nearest = nearestToBall(match, HOME.id);
    const controlledD = dist(controlled.x, controlled.y, match.ball.x, match.ball.y);
    if (nearest.player !== controlled && nearest.distance < controlledD - 80) {
      match.controlledIndex = match.players.indexOf(nearest.player);
    }
  }
}

// --- Main step -------------------------------------------------------------

export function stepMatch(match, dt, human) {
  if (match.phase === PHASE_TITLE || match.phase === PHASE_FULLTIME) return;
  if (match.phase === PHASE_PAUSED) return;

  if (match.phase === PHASE_GOAL) {
    match.goalTimer -= dt;
    match.bannerTimer -= dt;
    // The scorer jogs a little victory lap; everyone else holds still.
    const scorer = match.lastGoalTeam ? teamOf(match, match.lastGoalTeam)[3] : null;
    if (scorer) {
      scorer.x += Math.sin(match.elapsed * 6) * 12 * dt;
      scorer.y -= 20 * dt;
      clampToPitch(scorer, PLAYER.radius);
    }
    if (match.goalTimer <= 0) kickoff(match, otherTeamId(match.lastGoalTeam));
    return;
  }

  // PHASE_PLAY from here on.
  match.elapsed += dt;
  match.clock -= dt;
  if (match.bannerTimer > 0) match.bannerTimer -= dt;

  const owner = ballOwner(match);
  const now = match.elapsed;

  // Human input (or the autopilot, when a screenshot is being staged).
  const controlled = match.players[match.controlledIndex];
  if (match.autopilot) {
    if (controlled) stepAIPlayer(match, controlled, owner, dt, now);
  } else if (controlled && human) {
    stepControlled(match, dt, human.move, human.sprint);
    if (human.shoot) shoot(match, controlled);
    if (human.pass) passBall(match, controlled);
  }

  for (const p of match.players) {
    if (p === controlled && !match.autopilot) continue;
    stepAIPlayer(match, p, owner, dt, now);
  }

  for (const p of match.players) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Players slow down fast when nobody is driving them anywhere.
    p.vx *= Math.pow(0.12, dt);
    p.vy *= Math.pow(0.12, dt);
  }

  separatePlayers(match);
  collidePlayersWithBall(match);
  stepBall(match, dt);
  checkGoal(match);
  if (match.phase === PHASE_PLAY) {
    refreshControl(match);
    checkFullTime(match);
  }
}

// --- Debug hooks for the test driver --------------------------------------
// These mutate the live match so the headless test can stage a goal or a
// full-time whistle without playing a whole match by hand.
export const debug = {
  setClock(match, seconds) {
    match.clock = seconds;
  },
  forceGoal(match, teamId) {
    if (match.phase !== PHASE_PLAY) return false;
    // Put the ball a step inside the goal the team attacks and let the
    // normal goal check fire on the next step.
    match.ball.x = teamId === HOME.id ? PITCH.right + 10 : PITCH.left - 10;
    match.ball.y = PITCH_CENTER_Y;
    match.ball.vx = 0;
    match.ball.vy = 0;
    return true;
  },
  placeBallAt(match, x, y) {
    match.ball.x = x;
    match.ball.y = y;
    match.ball.vx = 0;
    match.ball.vy = 0;
  },
  teleportControlled(match, x, y) {
    const p = match.players[match.controlledIndex];
    if (!p) return;
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
  },
};
