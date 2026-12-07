// Everything the eye sees, drawn on one canvas: the striped pitch, goals,
// players, ball, scoreboard, and the title / goal / full-time screens.
// render() only reads the match — it never changes it — and returns the
// clickable buttons on screen this frame so main.js can hit-test clicks.
import { AWAY, HOME, PITCH, PITCH_CENTER_X, PITCH_CENTER_Y, PLAYER } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_PAUSED, PHASE_PLAY, PHASE_TITLE } from './match.js';
import { isMuted } from './audio.js';

const STRIPES = ['#2f9e44', '#2b8f3e'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clockText(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function drawPitch(ctx) {
  // Surroundings: dark green apron, then the striped playing surface.
  ctx.fillStyle = '#1d5c2e';
  ctx.fillRect(0, 0, 1280, 720);
  const stripeW = (PITCH.right - PITCH.left) / 12;
  for (let i = 0; i < 12; i += 1) {
    ctx.fillStyle = STRIPES[i % 2];
    ctx.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW + 1, PITCH.bottom - PITCH.top);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(PITCH_CENTER_X, PITCH.top);
  ctx.lineTo(PITCH_CENTER_X, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CENTER_X, PITCH_CENTER_Y, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(PITCH_CENTER_X, PITCH_CENTER_Y, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes and six-yard boxes at each end.
  for (const side of [-1, 1]) {
    const x0 = side === -1 ? PITCH.left : PITCH.right;
    const boxW = 118;
    const boxH = 250;
    ctx.strokeRect(
      side === -1 ? x0 : x0 - boxW,
      PITCH_CENTER_Y - boxH / 2,
      boxW,
      boxH,
    );
    const sixW = 52;
    const sixH = 150;
    ctx.strokeRect(
      side === -1 ? x0 : x0 - sixW,
      PITCH_CENTER_Y - sixH / 2,
      sixW,
      sixH,
    );
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(side === -1 ? x0 + 82 : x0 - 82, PITCH_CENTER_Y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Goals: white posts and a net drawn as a pale grid outside each line.
  for (const side of [-1, 1]) {
    const gx = side === -1 ? PITCH.left : PITCH.right;
    const x0 = side === -1 ? gx - PITCH.goalDepth : gx;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x0, PITCH_CENTER_Y - PITCH.goalHalf, PITCH.goalDepth, PITCH.goalHalf * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const x = x0 + (i / 4) * PITCH.goalDepth;
      ctx.beginPath();
      ctx.moveTo(x, PITCH_CENTER_Y - PITCH.goalHalf);
      ctx.lineTo(x, PITCH_CENTER_Y + PITCH.goalHalf);
      ctx.stroke();
    }
    for (let i = 0; i <= 6; i += 1) {
      const y = PITCH_CENTER_Y - PITCH.goalHalf + (i / 6) * PITCH.goalHalf * 2;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + PITCH.goalDepth, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx - 3, PITCH_CENTER_Y - PITCH.goalHalf - 3, 6, 8);
    ctx.fillRect(gx - 3, PITCH_CENTER_Y + PITCH.goalHalf - 5, 6, 8);
  }
}

function drawBall(ctx, ball) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 3, ball.y + 4, 9, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer(ctx, p, isControlled, teamColor, teamDark) {
  const r = p.role === 'GK' ? 15 : 14;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + 4, r, r * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  // The human's player gets a bright ring and a marker above the shirt.
  if (isControlled) {
    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd43b';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r - 16);
    ctx.lineTo(p.x - 7, p.y - r - 26);
    ctx.lineTo(p.x + 7, p.y - r - 26);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = teamColor;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = teamDark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Facing tick, so a pass direction is visible.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + p.faceX * (r + 4), p.y + p.faceY * (r + 4));
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x, p.y + 0.5);
}

function drawScoreboard(ctx, match) {
  const w = 460;
  const x = (1280 - w) / 2;
  ctx.fillStyle = 'rgba(12,20,16,0.88)';
  roundRect(ctx, x, 10, w, 58, 10);
  ctx.fill();
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = HOME.color;
  ctx.fillText(HOME.short, x + 64, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${match.homeScore}  -  ${match.awayScore}`, x + w / 2, 32);
  ctx.fillStyle = AWAY.color;
  ctx.fillText(AWAY.short, x + w - 64, 32);
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 24px system-ui, monospace';
  ctx.fillText(clockText(match.clock), x + w / 2, 58 - 4);
  // Mute button, top right.
  ctx.fillStyle = 'rgba(12,20,16,0.88)';
  roundRect(ctx, 1212, 10, 56, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(isMuted() ? 'MUTE' : 'SOUND', 1240, 31);
}

function button(ctx, id, label, x, y, w, h, primary = false) {
  const hover =
    ctx.__mouseX >= x && ctx.__mouseX <= x + w && ctx.__mouseY >= y && ctx.__mouseY <= y + h;
  ctx.fillStyle = primary ? (hover ? '#ffd43b' : '#fab005') : hover ? '#3a3f4a' : 'rgba(20,26,34,0.92)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = primary ? '#7a5200' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = primary ? '#241a00' : '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  return { id, x, y, w, h };
}

function dim(ctx) {
  ctx.fillStyle = 'rgba(8,14,10,0.62)';
  ctx.fillRect(0, 0, 1280, 720);
}

export function render(ctx, match, mouse) {
  ctx.__mouseX = mouse.x;
  ctx.__mouseY = mouse.y;
  const buttons = [];
  ctx.clearRect(0, 0, 1280, 720);
  drawPitch(ctx);

  if (match.phase === PHASE_TITLE) {
    dim(ctx);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('HARBOR LIGHTS', 640, 168);
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText('vs  MOUNTAIN FOXES', 640, 222);
    ctx.fillStyle = '#d7e5dd';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('A 5-a-side arcade match. Three minutes, two goals, one winner.', 640, 268);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Move  WASD / Arrows      Shoot  Space      Pass  X      Sprint  Shift', 640, 322);
    ctx.fillText('Switch player  Q      Pause  P      Mute  M      Restart  R', 640, 352);
    ctx.fillStyle = '#9fb3a8';
    ctx.fillText('You control the ringed Harbor Lights player — control follows the ball.', 640, 392);
    buttons.push(button(ctx, 'start', 'KICK OFF', 520, 440, 240, 58, true));
    buttons.push(button(ctx, 'mute', isMuted() ? 'Unmute  (M)' : 'Mute  (M)', 520, 512, 240, 44));
    drawScoreboard(ctx, match);
    buttons.push({ id: 'mute-corner', x: 1212, y: 10, w: 56, h: 40 });
    return buttons;
  }

  // The match is on (or paused / over): draw everyone on the pitch.
  const controlled = match.players[match.controlledIndex];
  for (const p of match.players) {
    const team = p.team === HOME.id ? HOME : AWAY;
    drawPlayer(ctx, p, p === controlled && match.phase === PHASE_PLAY, team.color, team.dark);
  }
  drawBall(ctx, match.ball);
  drawScoreboard(ctx, match);
  buttons.push({ id: 'mute-corner', x: 1212, y: 10, w: 56, h: 40 });

  if (match.phase === PHASE_GOAL && match.bannerTimer > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,14,10,0.45)';
    ctx.fillRect(0, 300, 1280, 110);
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('GOAL!', 640, 348);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`${match.scorerName}  ${match.homeScore} - ${match.awayScore}`, 640, 388);
  }

  if (match.phase === PHASE_PAUSED) {
    dim(ctx);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('PAUSED', 640, 330);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('Press P to resume', 640, 380);
    buttons.push(button(ctx, 'resume', 'Resume  (P)', 520, 420, 240, 54, true));
  }

  if (match.phase === PHASE_FULLTIME) {
    dim(ctx);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 60px system-ui, sans-serif';
    ctx.fillText('FULL TIME', 640, 210);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`${HOME.name}  ${match.homeScore} - ${match.awayScore}  ${AWAY.name}`, 640, 280);
    const verdict =
      match.homeScore > match.awayScore ? 'Harbor Lights take the harbour derby!'
      : match.awayScore > match.homeScore ? 'The Foxes steal it on the mountain road!'
      : 'Honours even — a proper derby draw.';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillStyle = '#d7e5dd';
    ctx.fillText(verdict, 640, 330);
    buttons.push(button(ctx, 'restart', 'PLAY AGAIN', 520, 400, 240, 58, true));
    buttons.push(button(ctx, 'title', 'Back to title', 520, 474, 240, 44));
  }
  return buttons;
}
