// The flight model: an honest arcade simulation. Throttle makes thrust, speed
// makes lift and control authority, bank makes turns, and the wing gives up
// below the stall — so a good sortie is flown, not steered. The model is a
// plain state advanced in fixed steps; rendering and rules live elsewhere.

import { PLANE, RUNWAY } from './config.js';
import { clamp, quatFromEulerYXZ, quatRotate, smoothstep, wrapAngle } from './math.js';
import { heightAt, onRunway } from './terrain.js';

/** Metres from the ground to the plane's origin when it sits on its gear. */
export const GEAR_HEIGHT = 2.05;

export function createPlane() {
  return {
    position: [RUNWAY.centerX - RUNWAY.length / 2 + 60, RUNWAY.elevation + GEAR_HEIGHT, RUNWAY.centerZ],
    heading: (RUNWAY.headingDeg * Math.PI) / 180,
    pitch: 0,
    bank: 0,
    speed: 0,
    verticalSpeed: 0,
    throttle: 0,
    throttleTarget: 0,
    fuel: PLANE.fuelCapacity,
    damage: 0,
    onGround: true,
    stalled: false,
    crashed: false,
    crashReason: '',
    propSpin: 0,
    shake: 0,
    brake: false,
    flaps: false,
  };
}

/** The plane's orientation as a quaternion (yaw, pitch, roll from heading/pitch/bank). */
export function planeQuaternion(plane) {
  return quatFromEulerYXZ(-plane.heading, plane.pitch, -plane.bank);
}

/** The unit forward vector the nose points along. */
export function planeForward(plane) {
  return quatRotate(planeQuaternion(plane), [0, 0, -1]);
}

/** Compass heading in degrees, 0 = north, 90 = east. */
export function headingDegrees(plane) {
  const f = planeForward(plane);
  const deg = (Math.atan2(f[0], -f[2]) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** Ground height under the plane, sea surface included. */
export function groundUnder(plane) {
  return Math.max(heightAt(plane.position[0], plane.position[2]), 0);
}

/**
 * Advance the plane one fixed step. `controls` carries pilot inputs in -1..1
 * (pitch: +1 pulls the nose up; roll: +1 banks right; rudder: +1 yaws right),
 * plus throttleTarget 0..1 and brake/flaps booleans. Returns flight events:
 * { tookOff, touchdown: {sink, onRunway, quality} | null, crashed: string | null }.
 */
export function stepPlane(plane, controls, dt) {
  const events = { tookOff: false, touchdown: null, crashed: null };
  if (plane.crashed) return events;

  // Throttle lever chases its target; the engine burns fuel doing it.
  const leverRate = 0.55;
  plane.throttle += clamp(controls.throttleTarget - plane.throttle, -leverRate * dt, leverRate * dt);
  const hasFuel = plane.fuel > 0;
  if (hasFuel) {
    plane.fuel = Math.max(0, plane.fuel - (PLANE.fuelBurnIdle + PLANE.fuelBurn * plane.throttle) * dt);
  }
  const thrust = hasFuel ? plane.throttle * PLANE.maxThrust * (1 - plane.damage / 260) : 0;

  const authority = clamp(plane.speed / PLANE.stallSpeed, 0.15, 1.12);
  const wasOnGround = plane.onGround;

  if (plane.onGround) {
    stepOnGround(plane, controls, thrust, dt, events);
  } else {
    stepInAir(plane, controls, thrust, authority, dt);
  }

  // Move along the nose.
  const forward = planeForward(plane);
  plane.position[0] += forward[0] * plane.speed * dt;
  plane.position[1] += forward[1] * plane.speed * dt;
  plane.position[2] += forward[2] * plane.speed * dt;

  // Stall sink: below flying speed the nose may point up but the plane descends.
  plane.stalled = !plane.onGround && plane.speed < PLANE.stallSpeed;
  if (plane.stalled) {
    plane.position[1] -= (PLANE.stallSpeed - plane.speed) * 0.42 * dt;
    plane.pitch -= 0.35 * dt * (1 - plane.speed / PLANE.stallSpeed);
  }

  plane.verticalSpeed = forward[1] * plane.speed - (plane.stalled ? (PLANE.stallSpeed - plane.speed) * 0.42 : 0);

  // Contact with the ground or the sea.
  const ground = groundUnder(plane);
  const restY = ground + GEAR_HEIGHT;
  if (plane.position[1] <= restY) {
    plane.position[1] = restY;
    if (!wasOnGround) {
      handleTouchdown(plane, ground, events);
      if (plane.crashed) return events;
    }
    plane.onGround = true;
  } else if (plane.position[1] > restY + 0.4) {
    plane.onGround = false;
  }

  // Keep the sortie inside the chart.
  const limit = 2680;
  plane.position[0] = clamp(plane.position[0], -limit, limit);
  plane.position[2] = clamp(plane.position[2], -limit, limit);

  // The propeller spins with the engine; the airframe shakes past the red line.
  plane.propSpin += (2 + plane.throttle * 55 + plane.speed * 0.12) * dt;
  const overspeed = smoothstep(PLANE.maxSpeed, PLANE.maxSpeed + 14, plane.speed);
  plane.shake = Math.max(overspeed, plane.stalled ? 0.35 : 0) + plane.damage / 320;

  return events;
}

function stepOnGround(plane, controls, thrust, dt, events) {
  // Roll out: thrust against drag, rolling resistance and the brakes.
  const drag = PLANE.idleDrag * plane.speed * plane.speed;
  let accel = thrust - drag - PLANE.groundRoll;
  if (controls.brake) accel -= PLANE.brakePower;
  if (plane.speed < 0.4 && plane.throttle < 0.05) accel = Math.min(accel, 0);
  plane.speed = Math.max(0, plane.speed + accel * dt);

  // Steering: nose wheel at taxi speed, rudder as it quickens.
  const steer = controls.rudder * 0.5 + controls.roll * 0.22;
  plane.heading = wrapAngle(plane.heading + steer * clamp(plane.speed / 16, 0, 1) * dt * 1.4);
  plane.bank = plane.bank * (1 - Math.min(1, dt * 6));

  // Rotation: pull gently at flying speed and the wing takes the weight.
  const targetPitch = controls.pitch > 0.25 && plane.speed > PLANE.rotateSpeed
    ? 0.16 * controls.pitch
    : 0;
  plane.pitch += clamp(targetPitch - plane.pitch, -dt * 0.5, dt * 0.5);
  if (plane.speed > PLANE.rotateSpeed && plane.pitch > 0.1) {
    plane.position[1] += 2.2 * dt;
    plane.onGround = false;
    events.tookOff = true;
  }
}

function stepInAir(plane, controls, thrust, authority, dt) {
  // Pitch and roll answer in proportion to the air over the wing.
  plane.pitch += controls.pitch * PLANE.pitchRate * authority * dt;
  plane.pitch = clamp(plane.pitch, -0.62, 0.5);
  // A held nose-up attitude bleeds into a gentle settle when the stick is free.
  if (Math.abs(controls.pitch) < 0.05) plane.pitch -= plane.pitch * 0.1 * dt;

  const targetBank = controls.roll * 1.05;
  const bankRate = PLANE.rollRate * clamp(authority, 0.3, 1);
  plane.bank += clamp(targetBank - plane.bank, -bankRate * dt, bankRate * dt);
  if (Math.abs(controls.roll) < 0.05) plane.bank -= plane.bank * 0.55 * dt; // wings level themselves

  // Bank becomes turn; the rudder trims it.
  const turnRate = Math.sin(plane.bank) * PLANE.turnPerBank * clamp(plane.speed / 44, 0.35, 1.25);
  plane.heading = wrapAngle(plane.heading + turnRate * dt + controls.rudder * PLANE.yawRate * authority * dt);

  // Flaps: more drag and a slower, steeper approach.
  const flapDrag = controls.flaps ? 0.9 : 0;
  const induced = PLANE.inducedDrag * Math.abs(Math.sin(plane.bank)) * plane.speed * 0.6;
  const drag = PLANE.idleDrag * plane.speed * plane.speed * (1 + flapDrag) + induced;
  const gravity = 9.81 * Math.sin(plane.pitch);
  plane.speed += (thrust - drag - gravity) * dt;
  plane.speed = Math.max(0, plane.speed);
}

function handleTouchdown(plane, ground, events) {
  const sink = -plane.verticalSpeed;
  const onStrip = onRunway(plane.position[0], plane.position[2]);
  const onWater = ground <= 0.01 && heightAt(plane.position[0], plane.position[2]) < 0;
  const bankDeg = Math.abs(plane.bank) * (180 / Math.PI);
  plane.pitch = Math.max(plane.pitch, 0);

  if (onWater) {
    plane.crashed = true;
    plane.crashReason = 'Ditched in the sea. The post is very wet.';
    events.crashed = plane.crashReason;
    return;
  }
  if (sink > 5.2 || bankDeg > 34) {
    plane.crashed = true;
    plane.crashReason = sink > 5.2
      ? 'Came down too hard — the gear folded and the sortie ended in the grass.'
      : 'Touched down sideways and cartwheeled. The Kestrel deserves better.';
    events.crashed = plane.crashReason;
    return;
  }
  let quality = 'firm';
  if (sink <= 1.3) quality = 'smooth';
  else if (sink <= 2.8) quality = 'firm';
  else quality = 'hard';
  if (quality === 'hard') plane.damage = Math.min(100, plane.damage + (sink - 2.8) * 16);
  if (!onStrip && quality !== 'smooth') plane.damage = Math.min(100, plane.damage + 6);
  if (plane.damage >= 100) {
    plane.crashed = true;
    plane.crashReason = 'The airframe gave up after one knock too many.';
    events.crashed = plane.crashReason;
    return;
  }
  events.touchdown = { sink, onRunway: onStrip, quality };
}
