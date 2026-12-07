// Harbor Lights FC vs Mountain Foxes — headless Chrome test + screenshot driver.
// Serves game/ locally, drives the installed Chrome over CDP with Node's
// built-in WebSocket, and:
//   1. loads the game, counts console errors and network requests (every
//      request must be localhost or a data: URI — zero external ones);
//   2. plays it with real key and mouse events: the match must start, the
//      clock must count down, the controlled player must move, a shot must
//      send the ball toward goal, a staged goal must change the score, and
//      the clock running out must end the match;
//   3. opens each ?shot= scene from shots.json and saves a real render as
//      screenshots/<name> (JPEG, 1280x720, under 256 KiB).
//   node test/chrome.test.mjs [--shoot-only]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const CHROME = '/home/hatch/workspace/.chrome/chrome-linux64/chrome';
const PORT = 8093;
const CDP_PORT = 9335;
const PROFILE = '/tmp/soccer-chrome-profile';
const shootOnly = process.argv.includes('--shoot-only');

let passed = 0;
let failed = 0;
function check(name, condition, detail = '') {
  if (condition) { passed += 1; console.log(`ok   ${name}`); }
  else { failed += 1; console.log(`FAIL ${name} ${detail}`); }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const res = await fetch(url); if (res.ok) return true; } catch { /* not up yet */ }
    await sleep(200);
  }
  return false;
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = [];
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners) fn(msg);
      }
    };
  }
  ready() { return new Promise((res) => { this.ws.onopen = res; }); }
  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    this.ws.send(JSON.stringify(msg));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(fn) { this.listeners.push(fn); }
}

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: root, stdio: 'ignore' });
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--window-size=1280,720', '--hide-scrollbars',
  'about:blank',
], { stdio: 'ignore' });

let exitCode = 0;
try {
  check('local server starts', await waitFor(`http://127.0.0.1:${PORT}/index.html`));
  check('chrome devtools responds', await waitFor(`http://127.0.0.1:${CDP_PORT}/json/list`));
  const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.ready();
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: page.id, flatten: true });
  const send = (m, p = {}) => cdp.send(m, p, sessionId);
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const consoleErrors = [];
  const requests = [];
  cdp.on((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Network.requestWillBeSent') {
      requests.push(msg.params.request.url);
    }
  });

  async function evalJs(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval failed');
    return r.result.value;
  }
  async function key(type, k, code, keyCode) {
    await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  async function tapKey(k, code, keyCode) {
    await key('keyDown', k, code, keyCode);
    await sleep(80);
    await key('keyUp', k, code, keyCode);
  }
  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async function navigate(url) {
    await send('Page.navigate', { url });
    await sleep(2500);
  }

  if (!shootOnly) {
    // --- Play test: load, kick off, move, shoot, score, full time. ---
    await navigate(`http://127.0.0.1:${PORT}/index.html`);
    check('game object exists', await evalJs(`!!window.__soccer`));
    check('title phase on load', await evalJs(`window.__soccer.phase === 'title'`));
    check('scoreboard starts 0-0', await evalJs(`window.__soccer.score.home === 0 && window.__soccer.score.away === 0`));
    // Click KICK OFF using the button rect the game itself reports.
    const startBtn = await evalJs(`window.__soccer.buttons.find((b) => b.id === 'start')`);
    check('start button present', !!startBtn, JSON.stringify(startBtn));
    await clickAt(startBtn.x + startBtn.w / 2, startBtn.y + startBtn.h / 2);
    await sleep(500);
    check('match starts on click', await evalJs(`window.__soccer.phase === 'play'`));
    // The clock must count down in real time.
    const clock0 = await evalJs(`window.__soccer.clock`);
    await sleep(2000);
    const clock1 = await evalJs(`window.__soccer.clock`);
    check('clock counts down', clock1 < clock0, `${clock0.toFixed(1)} -> ${clock1.toFixed(1)}`);
    // Hold ArrowRight: the controlled player must run right — and control
    // must stay on the same shirt while the ball is loose.
    const shirt0 = await evalJs(`window.__soccer.controlled.number`);
    const px0 = await evalJs(`window.__soccer.controlled.x`);
    await key('keyDown', 'ArrowRight', 'ArrowRight', 39);
    await sleep(1200);
    await key('keyUp', 'ArrowRight', 'ArrowRight', 39);
    const shirt1 = await evalJs(`window.__soccer.controlled.number`);
    const px1 = await evalJs(`window.__soccer.controlled.x`);
    check('control stays on one shirt', shirt1 === shirt0, `#${shirt0} -> #${shirt1}`);
    check('player moves with arrow keys', px1 - px0 > 60, `${Math.round(px0)} -> ${Math.round(px1)}`);
    // Shooting: put the ball at the controlled player's feet, confirm he
    // owns it, shoot, and the ball must fly toward the right-hand goal.
    await evalJs(`(() => {
      const s = window.__soccer;
      const c = s.controlled;
      s.debug.placeBallAt(c.x + 20, c.y);
      s.debug.teleportControlled(c.x, c.y);
      return true;
    })()`);
    await sleep(200);
    check('controlled player owns the placed ball', await evalJs(`(() => {
      const o = window.__soccer.owner;
      const c = window.__soccer.controlled;
      return !!o && o.team === 'home' && o.number === c.number;
    })()`));
    await tapKey(' ', 'Space', 32);
    await sleep(250);
    const ballVx = await evalJs(`window.__soccer.ball.vx`);
    check('shooting sends the ball toward goal', ballVx > 200, `vx=${Math.round(ballVx)}`);
    // A staged goal must change the score and show the celebration.
    const scored = await evalJs(`window.__soccer.debug.forceGoal('home')`);
    await sleep(300);
    check('goal registers', scored && await evalJs(`window.__soccer.score.home === 1`), `score=${JSON.stringify(await evalJs(`window.__soccer.score`))}`);
    check('goal phase shows celebration', await evalJs(`window.__soccer.phase === 'goal'`));
    await sleep(3200);
    check('kickoff resumes after a goal', await evalJs(`window.__soccer.phase === 'play'`));
    // Fast-forward the clock: the final whistle must end the match.
    await evalJs(`window.__soccer.debug.setClock(1)`);
    await sleep(1800);
    check('full time ends the match', await evalJs(`window.__soccer.phase === 'fulltime'`));
    check('no console errors while playing', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
    const external = requests.filter((u) => !u.startsWith(`http://127.0.0.1:${PORT}`) && !u.startsWith('data:') && !u.startsWith('about:'));
    check('zero external network requests', external.length === 0, external.slice(0, 3).join(', '));
  }

  // --- Screenshots: real renders of each ?shot= scene. ---
  const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
  mkdirSync(join(root, 'screenshots'), { recursive: true });
  for (const shot of shots) {
    await navigate(`http://127.0.0.1:${PORT}/index.html${shot.query}`);
    await sleep(1200);
    const ready = await evalJs(`window.__shotReady === true`);
    check(`shot scene ready: ${shot.name}`, ready);
    if (shot.query.includes('shot=goal')) {
      check('goal scene shows a goal', await evalJs(`window.__soccer.phase === 'goal' && window.__soccer.score.home + window.__soccer.score.away >= 1`));
    }
    if (shot.query.includes('shot=fulltime')) {
      check('fulltime scene shows the whistle', await evalJs(`window.__soccer.phase === 'fulltime'`));
    }
    if (shot.query.includes('shot=play')) {
      check('play scene is mid-match', await evalJs(`window.__soccer.phase === 'play'`));
    }
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    const buf = Buffer.from(data, 'base64');
    const out = join(root, 'screenshots', shot.name);
    writeFileSync(out, buf);
    const bytes = statSync(out).size;
    check(`screenshot ${shot.name} under 256 KiB`, bytes < 262144, `${bytes} bytes`);
    console.log(`     ${shot.name}: ${bytes} bytes`);
  }
  // Shot scenes must also be error-free.
  check('no console errors in shot scenes', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
} finally {
  chrome.kill('SIGKILL');
  server.kill('SIGKILL');
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) exitCode = 1;
process.exit(exitCode);
