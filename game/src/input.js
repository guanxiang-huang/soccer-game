// Keyboard + mouse state for the match. The game polls `keys` every frame
// instead of reacting to single events, so holding a direction keeps the
// player running; edge-triggered actions (shoot, pass, switch) are exposed
// through `consumePressed` so each press fires exactly once.
const held = new Set();
const pressed = new Set();

const CODE_BY_KEY = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  Space: 'shoot',
  KeyX: 'pass',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyQ: 'switch',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  Enter: 'confirm',
};

export const input = {
  mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 },

  // Is a logical action held down right now?
  held(action) {
    return held.has(action);
  },

  // True once per physical press; clears after the game reads it.
  consumePressed(action) {
    if (!pressed.has(action)) return false;
    pressed.delete(action);
    return true;
  },

  // Direction vector from the movement keys, normalised.
  moveVector() {
    let x = 0;
    let y = 0;
    if (held.has('left')) x -= 1;
    if (held.has('right')) x += 1;
    if (held.has('up')) y -= 1;
    if (held.has('down')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.hypot(x, y);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  },

  // True when the player is pressing any movement key.
  moving() {
    return held.has('left') || held.has('right') || held.has('up') || held.has('down');
  },

  attach(canvas, onFirstGesture) {
    let gestured = false;
    const gesture = () => {
      if (gestured) return;
      gestured = true;
      onFirstGesture();
    };
    window.addEventListener('keydown', (event) => {
      const action = CODE_BY_KEY[event.code];
      if (!action) return;
      // Arrows and Space scroll the page; the canvas owns them here.
      event.preventDefault();
      gesture();
      if (!event.repeat) pressed.add(action);
      held.add(action);
    });
    window.addEventListener('keyup', (event) => {
      const action = CODE_BY_KEY[event.code];
      if (action) held.delete(action);
    });
    window.addEventListener('blur', () => held.clear());
    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      input.mouse.x = event.clientX - rect.left;
      input.mouse.y = event.clientY - rect.top;
    });
    canvas.addEventListener('mousedown', (event) => {
      const rect = canvas.getBoundingClientRect();
      input.mouse.x = event.clientX - rect.left;
      input.mouse.y = event.clientY - rect.top;
      input.mouse.clicked = true;
      input.mouse.clickX = input.mouse.x;
      input.mouse.clickY = input.mouse.y;
      gesture();
    });
  },

  // The game calls this once per frame after handling the click.
  consumeClick() {
    if (!input.mouse.clicked) return null;
    input.mouse.clicked = false;
    return { x: input.mouse.clickX, y: input.mouse.clickY };
  },
};
