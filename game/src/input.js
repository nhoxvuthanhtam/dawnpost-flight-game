// Pilot input: the keyboard flies the plane, the mouse can steer it too, and
// a handful of keys run the sortie (camera, flaps, brakes, pause, restart).
// Input is sampled as smooth axes so a tapped key still feels like a stick.

export const ACTION = {
  CONFIRM: 'confirm',
  PAUSE: 'pause',
  CAMERA: 'camera',
  FLAPS: 'flaps',
  BRAKE: 'brake',
  RESTART: 'restart',
  MUTE: 'mute',
  MENU: 'menu',
};

export function createInput(windowTarget) {
  const keys = new Set();
  const pressed = new Set();
  let mouseSteer = null; // {x, y} in -1..1 while the button is held and dragged
  let mouseDown = false;

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    pressed.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  function onMouseDown(event) {
    mouseDown = true;
    mouseSteer = { x: 0, y: 0, startX: event.clientX, startY: event.clientY };
  }
  function onMouseMove(event) {
    if (!mouseDown || !mouseSteer) return;
    mouseSteer.x = Math.max(-1, Math.min(1, (event.clientX - mouseSteer.startX) / 140));
    mouseSteer.y = Math.max(-1, Math.min(1, (event.clientY - mouseSteer.startY) / 140));
  }
  function onMouseUp() {
    mouseDown = false;
    mouseSteer = null;
  }
  function onBlur() {
    keys.clear();
    mouseDown = false;
    mouseSteer = null;
  }

  windowTarget.addEventListener('keydown', onKeyDown);
  windowTarget.addEventListener('keyup', onKeyUp);
  windowTarget.addEventListener('mousedown', onMouseDown);
  windowTarget.addEventListener('mousemove', onMouseMove);
  windowTarget.addEventListener('mouseup', onMouseUp);
  windowTarget.addEventListener('blur', onBlur);

  const has = (...codes) => codes.some((code) => keys.has(code));
  const tapped = (...codes) => codes.some((code) => pressed.has(code));

  return {
    /** Smooth flight axes for this frame: pitch +1 pulls up, roll +1 banks right. */
    axes() {
      let pitch = 0;
      let roll = 0;
      let rudder = 0;
      if (has('ArrowUp') || has('KeyS')) pitch -= 1; // pushing the stick forward
      if (has('ArrowDown') || has('KeyW')) pitch += 1; // pulling back climbs
      if (has('ArrowLeft') || has('KeyA')) roll -= 1;
      if (has('ArrowRight') || has('KeyD')) roll += 1;
      if (has('KeyQ')) rudder -= 1;
      if (has('KeyE')) rudder += 1;
      if (mouseSteer) {
        roll += mouseSteer.x;
        pitch += -mouseSteer.y;
      }
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        rudder: Math.max(-1, Math.min(1, rudder)),
      };
    },
    /** Throttle keys are held, not tapped: Shift opens it, Control closes it. */
    throttleHeld() {
      let delta = 0;
      if (has('ShiftLeft', 'ShiftRight', 'KeyR')) delta += 1;
      if (has('ControlLeft', 'ControlRight', 'KeyF')) delta -= 1;
      if (has('Digit0')) return { set: 0 };
      if (has('Digit1')) return { set: 1 };
      return { delta };
    },
    brakeHeld() {
      return has('KeyB', 'Space');
    },
    /** One-shot actions tapped since the last call; reading clears them. */
    actions() {
      const out = [];
      if (tapped('Enter', 'Space')) out.push(ACTION.CONFIRM);
      if (tapped('KeyP', 'Escape')) out.push(ACTION.PAUSE);
      if (tapped('KeyC', 'KeyV')) out.push(ACTION.CAMERA);
      if (tapped('KeyG')) out.push(ACTION.FLAPS);
      if (tapped('KeyB')) out.push(ACTION.BRAKE);
      if (tapped('KeyT')) out.push(ACTION.RESTART);
      if (tapped('KeyM')) out.push(ACTION.MUTE);
      if (tapped('KeyH')) out.push(ACTION.MENU);
      pressed.clear();
      return out;
    },
  };
}
