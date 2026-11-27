// Staged scenes for the entry's screenshots: each one puts the real game —
// its own plane, terrain, rings and instruments — into a moment worth
// framing, renders it with the game's own code, and flags readiness.
//   ?shot=title     the hangar screen over the parked Kestrel
//   ?shot=cover     banking over the bay toward the third dawn ring
//   ?shot=approach  cockpit view on final into Kestrel Field
//   ?shot=rings     threading the harbour rings at dawn
//   ?shot=landing   rolling out after a smooth touchdown
// These are photographs of the game, not paintings: nothing is drawn here
// that the game does not draw itself in play.

import { CAMERA_COCKPIT } from './camera.js';
import { RUNWAY } from './config.js';

function placePlane(world, spec) {
  const plane = world.plane;
  plane.position = spec.position;
  plane.heading = (spec.headingDeg * Math.PI) / 180;
  plane.pitch = spec.pitch ?? 0;
  plane.bank = spec.bank ?? 0;
  plane.speed = spec.speed ?? 0;
  plane.throttle = spec.throttle ?? 0;
  plane.onGround = spec.onGround ?? false;
  plane.fuel = spec.fuel ?? 80;
  plane.verticalSpeed = spec.verticalSpeed ?? 0;
  plane.propSpin = 2.2;
}

export function stageShot(name, world) {
  if (name === 'title') {
    world.selectSortie(0);
    world.setTime(9.5); // the orbit's three-quarter dawn angle
    return 'title';
  }
  if (name === 'cover') {
    world.startSortie(0);
    world.mission.index = 2;
    world.mission.score = 300;
    world.mission.ringsFlown = 2;
    placePlane(world, {
      position: [395, 128, -330],
      headingDeg: 118, pitch: 0.03, bank: -0.38, speed: 47, throttle: 0.72, fuel: 84, verticalSpeed: 1.4,
    });
    return 'cover';
  }
  if (name === 'approach') {
    world.startSortie(0);
    world.mission.index = world.mission.sortie.objectives.length - 1;
    world.mission.score = 900;
    world.mission.ringsFlown = 7;
    world.setCameraMode(CAMERA_COCKPIT);
    placePlane(world, {
      position: [RUNWAY.centerX - 700, RUNWAY.elevation + 58, RUNWAY.centerZ + 6],
      headingDeg: 90, pitch: -0.06, bank: 0.02, speed: 33, throttle: 0.34, fuel: 61, verticalSpeed: -1.9,
    });
    return 'approach';
  }
  if (name === 'rings') {
    world.startSortie(0);
    world.mission.index = 3;
    world.mission.score = 450;
    world.mission.ringsFlown = 3;
    placePlane(world, {
      position: [760, 142, 60],
      headingDeg: 168, pitch: -0.02, bank: 0.42, speed: 52, throttle: 0.8, fuel: 77, verticalSpeed: -0.8,
    });
    return 'rings';
  }
  if (name === 'landing') {
    world.startSortie(0);
    world.mission.index = world.mission.sortie.objectives.length - 1;
    world.mission.score = 900;
    world.mission.ringsFlown = 7;
    world.mission.message = 'Down and safe — a smooth landing. +500';
    world.mission.messageUntil = 1e9;
    placePlane(world, {
      position: [RUNWAY.centerX - 120, RUNWAY.elevation + 2.05, RUNWAY.centerZ],
      headingDeg: 90, pitch: 0, bank: 0, speed: 13, throttle: 0.05, fuel: 58, onGround: true,
    });
    return 'landing';
  }
  return 'title';
}
