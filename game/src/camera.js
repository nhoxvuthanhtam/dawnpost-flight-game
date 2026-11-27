// The cameras: a chase view that sits behind and above the tail and leans
// into the turn without ever fighting the pilot, a cockpit view from the
// pilot's eye, and a slow orbit for the title screen. All three answer with
// an eye position, a look target and a field of view.

import { PILOT_EYE } from './aircraft.js';
import { PLANE } from './config.js';
import { add, clamp, lerp, quatRotate, scale, sub } from './math.js';
import { planeForward, planeQuaternion } from './flight-model.js';

export const CAMERA_CHASE = 'chase';
export const CAMERA_COCKPIT = 'cockpit';
export const CAMERA_ORBIT = 'orbit';

export function createCamera() {
  let smoothedPos = null;
  let smoothedLook = null;

  /** Chase: behind the tail, above it, easing toward where the plane points. */
  function chase(plane, dt) {
    const q = planeQuaternion(plane);
    const back = quatRotate(q, [0, 0, 1]);
    const up = quatRotate(q, [0, 1, 0]);
    const anchor = add(plane.position, add(scale(back, 13.5), scale(up, 4.6)));
    // Exponential smoothing is exact at any frame rate: the camera closes
    // the same share of the gap per second however fast frames arrive.
    if (!smoothedPos) smoothedPos = anchor;
    const ease = 1 - Math.exp(-dt * 5.2);
    smoothedPos = [
      lerp(smoothedPos[0], anchor[0], ease),
      lerp(smoothedPos[1], anchor[1], ease),
      lerp(smoothedPos[2], anchor[2], ease),
    ];
    const lookTarget = add(plane.position, scale(planeForward(plane), 26));
    if (!smoothedLook) smoothedLook = lookTarget;
    const lookEase = 1 - Math.exp(-dt * 9);
    smoothedLook = [
      lerp(smoothedLook[0], lookTarget[0], lookEase),
      lerp(smoothedLook[1], lookTarget[1], lookEase),
      lerp(smoothedLook[2], lookTarget[2], lookEase),
    ];
    const speedKick = clamp((plane.speed - PLANE.cruiseSpeed) / 90, 0, 0.16);
    return { eye: smoothedPos, target: smoothedLook, fov: 1.08 + speedKick, up: [0, 1, 0] };
  }

  /** Cockpit: the pilot's eye, looking where the nose points, world rolling with the plane. */
  function cockpit(plane) {
    const q = planeQuaternion(plane);
    const eye = add(plane.position, quatRotate(q, PILOT_EYE));
    const target = add(eye, planeForward(plane));
    const up = quatRotate(q, [0, 1, 0]);
    smoothedPos = null;
    smoothedLook = null;
    return { eye, target, fov: 1.15, up };
  }

  /** Orbit: a slow circle around a parked plane, for the title screen. */
  function orbit(center, time) {
    const angle = time * 0.07;
    const eye = [
      center[0] + Math.cos(angle) * 19,
      center[1] + 4.6 + Math.sin(time * 0.23) * 1.1,
      center[2] + Math.sin(angle) * 19,
    ];
    smoothedPos = null;
    smoothedLook = null;
    return { eye, target: [center[0], center[1] + 1, center[2]], fov: 0.95, up: [0, 1, 0] };
  }

  return { chase, cockpit, orbit };
}

export function viewUpFor(camera, plane) {
  return camera.up ?? [0, 1, 0];
}

export function lookTargetOf(camera) {
  return camera.target;
}

export function eyeOf(camera) {
  return camera.eye;
}

export { sub as _sub };
