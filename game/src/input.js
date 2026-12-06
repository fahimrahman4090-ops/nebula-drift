// Nebula Drift — keyboard and mouse. Held keys steer; one-shot presses are
// queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. The mouse aims the blaster
// and picks things on the chart; the keyboard flies the ship.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CHART = 4;
export const ACTION_SCAN = 8;
export const ACTION_SHOP = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const CHART = new Set(['KeyC']);
const SCAN = new Set(['KeyQ']);
const SHOP = new Set(['KeyB', 'Tab']);

export function createInput(canvas) {
  const keys = { up: false, down: false, left: false, right: false, fire: false, mine: false };
  const mouse = { x: 0, y: 0, inCanvas: false };
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) keys.up = true;
    else if (DOWN.has(event.code)) keys.down = true;
    else if (LEFT.has(event.code)) keys.left = true;
    else if (RIGHT.has(event.code)) keys.right = true;
    else if (event.code === 'Space') { keys.fire = true; if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (event.code === 'KeyE') keys.mine = true;
    else if (CONFIRM.has(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (CHART.has(event.code)) { if (!event.repeat) actions |= ACTION_CHART; }
    else if (SCAN.has(event.code)) { if (!event.repeat) actions |= ACTION_SCAN; }
    else if (SHOP.has(event.code)) { if (!event.repeat) actions |= ACTION_SHOP; }
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) keys.up = false;
    else if (DOWN.has(event.code)) keys.down = false;
    else if (LEFT.has(event.code)) keys.left = false;
    else if (RIGHT.has(event.code)) keys.right = false;
    else if (event.code === 'Space') keys.fire = false;
    else if (event.code === 'KeyE') keys.mine = false;
  });
  window.addEventListener('blur', () => {
    keys.up = keys.down = keys.left = keys.right = keys.fire = keys.mine = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.inCanvas = true;
  });
  canvas.addEventListener('pointerleave', () => { mouse.inCanvas = false; });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) keys.fire = true;
    else if (event.button === 2) actions |= ACTION_SCAN;
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 0) keys.fire = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    keys, mouse,
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
