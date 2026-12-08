// input.js — keyboard and mouse state, one job: turn raw device events
// into the small set of intents the game loop reads each frame.
// Scheme (shown on screen): WASD / arrows move, Space or Z pass,
// hold X or hold the mouse button to charge a shot and release to shoot
// (a mouse shot aims at the cursor), Shift sprint, P pause, R restart,
// M mute, Enter start.

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    moveX: 0, // -1..1, recomputed each frame from held keys
    moveY: 0,
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
    passPressed: false, // edge-triggered: true for one frame after Space/Z
    shotHeld: false, // X key or mouse button currently held
    shotReleased: false, // edge-triggered: true for one frame after release
    pausePressed: false,
    restartPressed: false,
    mutePressed: false,
    startPressed: false, // Enter / Space / click on the kickoff screen
    anyKey: false, // any key or click, wakes the audio context
  };

  const MOVE_KEYS = {
    ArrowLeft: [-1, 0], KeyA: [-1, 0],
    ArrowRight: [1, 0], KeyD: [1, 0],
    ArrowUp: [0, -1], KeyW: [0, -1],
    ArrowDown: [0, 1], KeyS: [0, 1],
  };

  function refreshMove() {
    let x = 0;
    let y = 0;
    for (const code of input.keys) {
      const d = MOVE_KEYS[code];
      if (d) {
        x += d[0];
        y += d[1];
      }
    }
    const len = Math.hypot(x, y);
    input.moveX = len > 0 ? x / len : 0;
    input.moveY = len > 0 ? y / len : 0;
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    input.anyKey = true;
    if (e.repeat) return;
    input.keys.add(e.code);
    if (e.code === 'Space' || e.code === 'KeyZ') {
      input.passPressed = true;
      input.startPressed = true;
    }
    if (e.code === 'Enter') input.startPressed = true;
    if (e.code === 'KeyP') input.pausePressed = true;
    if (e.code === 'KeyR') input.restartPressed = true;
    if (e.code === 'KeyM') input.mutePressed = true;
    refreshMove();
  });

  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
    if (e.code === 'KeyX') input.shotReleased = true;
    refreshMove();
  });

  function canvasPos(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    };
  }

  canvas.addEventListener('mousemove', (e) => {
    const p = canvasPos(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
  });

  canvas.addEventListener('mousedown', (e) => {
    input.anyKey = true;
    const p = canvasPos(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
    input.mouseDown = true;
    input.startPressed = true;
  });

  window.addEventListener('mouseup', () => {
    if (input.mouseDown) input.shotReleased = true;
    input.mouseDown = false;
  });

  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouseDown = false;
    refreshMove();
  });

  // Called once per frame by the loop: fold held keys into shot state.
  // The loop clears the edge flags with endFrame after reading them.
  input.beginFrame = () => {
    input.shotHeld = input.keys.has('KeyX') || input.mouseDown;
    input.shotByMouse = input.mouseDown; // mouse shots aim at the cursor
  };

  input.endFrame = () => {
    input.passPressed = false;
    input.shotReleased = false;
    input.pausePressed = false;
    input.restartPressed = false;
    input.mutePressed = false;
    input.startPressed = false;
    input.anyKey = false;
  };

  return input;
}
