// Harbor Lights FC vs Mountain Foxes — a top-down arcade 5-a-side match.
// All tuning numbers for the pitch, players, ball and match length live here
// so the rules in match.js can stay readable.
export const VIEW = { width: 1280, height: 720 };

// The pitch sits inside the canvas with room for the scoreboard above it and
// the goal nets sticking out at each end.
export const PITCH = {
  left: 96,
  top: 84,
  right: 1184,
  bottom: 656,
  goalDepth: 30,
  goalHalf: 78, // half the height of a goal mouth
};
export const PITCH_CENTER_X = (PITCH.left + PITCH.right) / 2;
export const PITCH_CENTER_Y = (PITCH.top + PITCH.bottom) / 2;

export const MATCH_SECONDS = 180; // a 3:00 match
export const GOAL_CELEBRATION_SECONDS = 2.6;

export const PLAYER = {
  radius: 14,
  keeperRadius: 15,
  // px per second on the ground; sprint multiplies this.
  speed: 235,
  sprintMultiplier: 1.35,
  // How close a player must be to own the ball.
  controlRadius: 26,
  // How far a shot carries the ball before friction eats it.
  shootPower: 780,
  passPower: 520,
};

export const BALL = {
  radius: 8,
  // Per-second velocity retention: the ball loses ~65% of its speed a second
  // after a kick, so passes die at a teammate's feet instead of rolling on.
  friction: 0.35,
  maxSpeed: 980,
};

// Team colours, names and the end each side defends. Home defends the left
// goal and attacks to the right; away is the mirror image.
export const HOME = {
  id: 'home',
  name: 'Harbor Lights',
  short: 'HBR',
  color: '#19b8a6',
  dark: '#0d7a6e',
  attackDir: 1,
};
export const AWAY = {
  id: 'away',
  name: 'Mountain Foxes',
  short: 'FOX',
  color: '#f07a2e',
  dark: '#a34d12',
  attackDir: -1,
};

// Where each shirt lines up at kickoff, as fractions of the pitch. The
// keeper guards the goal line, two defenders sit deep, two attackers push up.
export function formationSpots(team) {
  const dir = team.attackDir;
  const cx = PITCH_CENTER_X;
  const cy = PITCH_CENTER_Y;
  const w = PITCH.right - PITCH.left;
  const h = PITCH.bottom - PITCH.top;
  const gx = dir === 1 ? PITCH.left + 26 : PITCH.right - 26;
  return [
    { role: 'GK', x: gx, y: cy },
    { role: 'DF', x: cx - dir * w * 0.28, y: cy - h * 0.26 },
    { role: 'DF', x: cx - dir * w * 0.28, y: cy + h * 0.26 },
    { role: 'FW', x: cx - dir * w * 0.06, y: cy - h * 0.12 },
    { role: 'FW', x: cx - dir * w * 0.06, y: cy + h * 0.12 },
  ];
}

// A tiny seeded generator so screenshot scenes are reproducible: the same
// seed always stages the same frame.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
