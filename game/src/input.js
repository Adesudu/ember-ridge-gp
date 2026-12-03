// input.js — keyboard and mouse, one place. Arrow keys / WASD drive,
// Enter starts, R restarts, P pauses, M mutes. Mouse clicks hit the
// on-screen buttons (start, restart, mute) and the canvas reports where.

export function makeInput(canvas) {
  const input = {
    up: false, down: false, left: false, right: false,
    enter: false, restart: false, pause: false, mute: false,
    mouseX: 0, mouseY: 0, clicked: false,
    // Buttons the game registers each frame: { id, x, y, w, h } in canvas
    // CSS pixels. A click inside one fires its action once.
    buttons: [],
    _pressed: new Set(),
  };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
  };

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    const name = KEYMAP[e.code];
    if (name) input[name] = true;
    if (e.code === 'Enter' || e.code === 'Space') input.enter = true;
    if (e.code === 'KeyR') input.restart = true;
    if (e.code === 'KeyP' || e.code === 'Escape') input.pause = true;
    if (e.code === 'KeyM') input.mute = true;
  }

  function onKeyUp(e) {
    const name = KEYMAP[e.code];
    if (name) input[name] = false;
    if (e.code === 'Enter' || e.code === 'Space') input.enter = false;
  }

  function onMouseMove(e) {
    const r = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - r.left;
    input.mouseY = e.clientY - r.top;
  }

  function onClick(e) {
    onMouseMove(e);
    input.clicked = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('click', onClick);

  // Driving controls in the shape car.js expects.
  input.drive = function () {
    return {
      throttle: input.up ? 1 : 0,
      brake: input.down,
      steer: (input.left ? -1 : 0) + (input.right ? 1 : 0),
    };
  };

  // Consume a one-shot key (restart / pause / mute / enter) exactly once.
  input.consume = function (name) {
    if (input[name]) {
      input[name] = false;
      return true;
    }
    return false;
  };

  // Which registered button, if any, the last click landed on.
  input.clickedButton = function () {
    if (!input.clicked) return null;
    input.clicked = false;
    for (const b of input.buttons) {
      if (input.mouseX >= b.x && input.mouseX <= b.x + b.w &&
          input.mouseY >= b.y && input.mouseY <= b.y + b.h) {
        return b.id;
      }
    }
    return null;
  };

  input.hoverButton = function () {
    for (const b of input.buttons) {
      if (input.mouseX >= b.x && input.mouseX <= b.x + b.w &&
          input.mouseY >= b.y && input.mouseY <= b.y + b.h) {
        return b.id;
      }
    }
    return null;
  };

  input.beginFrame = function () {
    input.buttons = [];
  };

  input.registerButton = function (id, x, y, w, h) {
    input.buttons.push({ id, x, y, w, h });
  };

  return input;
}
