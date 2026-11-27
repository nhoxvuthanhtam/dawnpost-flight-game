// The world: owns the plane, the mission, the screens and the weather, steps
// the simulation, and paints each frame — terrain, sea, town and pines, the
// glowing rings and beacon pillars, the plane and its spinning propeller —
// then hands the overlay to the HUD. Screens: title, flying, paused, result.

import { buildAircraftMesh, buildPropellerMesh, PROPELLER_AT } from './aircraft.js';
import { CAMERA_CHASE, CAMERA_COCKPIT, CAMERA_ORBIT, createCamera } from './camera.js';
import { PALETTE, RUNWAY, SCORE } from './config.js';
import { createPlane, groundUnder, planeQuaternion, stepPlane } from './flight-model.js';
import { createBuilder } from './geometry.js';
import {
  mat4LookAt, mat4Multiply, mat4Perspective, mat4RotationX, mat4RotationY,
  mat4Translation, quatToMat4,
} from './math.js';
import {
  SORTIES, createMission, currentObjective, freeFlightLanded, updateMission,
} from './missions.js';
import {
  buildCloudMesh, buildPropsMesh, buildRunwayMesh, buildTerrainMesh, buildWaterMesh, heightAt,
} from './terrain.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_FLYING = 'flying';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULT = 'result';

/** One beacon's pillar of light, rebuilt per beacon so each stands alone. */
function buildBeaconMesh() {
  const b = createBuilder();
  b.cylinder([0, 60, 0], 3.2, 120, PALETTE.beacon, 8);
  b.cone([0, 0, 0], 16, 5, PALETTE.beacon, 12);
  return b.build();
}

/** One sky ring standing at the origin, facing +z; the world matrix aims it. */
function buildRingMesh() {
  const b = createBuilder();
  b.torus([0, 0, 0], 15, 1.1, PALETTE.ring, 30, 8);
  return b.build();
}

export function createWorld(renderer, audio) {
  const meshes = {
    terrain: renderer.createMesh(buildTerrainMesh()),
    water: renderer.createMesh(buildWaterMesh()),
    props: renderer.createMesh(buildPropsMesh()),
    runway: renderer.createMesh(buildRunwayMesh()),
    clouds: renderer.createMesh(buildCloudMesh()),
    plane: renderer.createMesh(buildAircraftMesh()),
    propeller: renderer.createMesh(buildPropellerMesh()),
    beacon: renderer.createMesh(buildBeaconMesh()),
    ring: renderer.createMesh(buildRingMesh()),
  };
  const camera = createCamera();

  let screen = SCREEN_TITLE;
  let plane = createPlane();
  let sortieIndex = 0;
  let mission = createMission(SORTIES[0]);
  let cameraMode = CAMERA_CHASE;
  let time = 0;
  let throttleTarget = 0;
  let flaps = false;
  let best = 0;
  let banner = '';
  let bannerUntil = 0;
  let finishAt = -1;
  let stallWarnedAt = -10;
  let cloudDrift = 0;

  function startSortie(index) {
    sortieIndex = index;
    plane = createPlane();
    mission = createMission(SORTIES[index]);
    mission.startedAt = time;
    plane.fuel = SORTIES[index].fuel;
    throttleTarget = 0;
    flaps = false;
    finishAt = -1;
    cameraMode = CAMERA_CHASE;
    banner = SORTIES[index].brief;
    bannerUntil = time + 7;
    screen = SCREEN_FLYING;
  }

  function finishSortie() {
    mission.finalScore = Math.max(0, mission.score - Math.round(plane.damage) * SCORE.damagePenalty);
    if (mission.finalScore > best) best = mission.finalScore;
    screen = SCREEN_RESULT;
  }

  /** The wind of the current sortie, with a slow gust on top. */
  function windNow() {
    const base = mission.sortie.wind;
    const gust = Math.sin(time * 0.35) * 0.9 + Math.sin(time * 1.17) * 0.4;
    return [base[0] + gust * 0.4, base[1] + gust];
  }

  function step(dt, input) {
    time += dt;
    cloudDrift = time * 2.2;
    const actions = input.actions();

    if (screen === SCREEN_TITLE) {
      if (actions.includes('confirm')) startSortie(sortieIndex);
      return;
    }
    if (screen === SCREEN_RESULT) {
      if (actions.includes('confirm')) startSortie(sortieIndex);
      else if (actions.includes('menu')) screen = SCREEN_TITLE;
      return;
    }
    if (actions.includes('pause')) {
      screen = screen === SCREEN_PAUSED ? SCREEN_FLYING : SCREEN_PAUSED;
      return;
    }
    if (screen === SCREEN_PAUSED) return;

    // Flying.
    if (actions.includes('camera')) {
      cameraMode = cameraMode === CAMERA_CHASE ? CAMERA_COCKPIT : CAMERA_CHASE;
    }
    if (actions.includes('flaps')) flaps = !flaps;
    if (actions.includes('restart')) startSortie(sortieIndex);
    if (actions.includes('mute')) audio.toggleMute();
    if (actions.includes('menu')) {
      screen = SCREEN_TITLE;
      plane = createPlane();
      return;
    }

    const axes = input.axes();
    const throttle = input.throttleHeld();
    if (typeof throttle.set === 'number') throttleTarget = throttle.set;
    else throttleTarget = clamp01(throttleTarget + throttle.delta * dt * 0.55);

    const controls = {
      pitch: axes.pitch,
      roll: axes.roll,
      rudder: axes.rudder,
      throttleTarget,
      brake: input.brakeHeld(),
      flaps,
    };

    const subSteps = 2;
    let lastEvents = null;
    for (let i = 0; i < subSteps; i += 1) {
      const events = stepPlane(plane, controls, dt / subSteps);
      // The wind takes the plane with it once it leaves the ground.
      if (!plane.onGround) {
        const wind = windNow();
        plane.position[0] += wind[0] * (dt / subSteps);
        plane.position[2] += wind[1] * (dt / subSteps);
      }
      if (events.tookOff && mission.elapsed === 0) mission.startedAt = time;
      if (events.touchdown) {
        audio.touchdown();
        // A scored landing finishes the sortie once the roll-out settles;
        // the check after the substeps watches for it.
        updateMission(mission, plane, events.touchdown, time);
        freeFlightLanded(mission, events.touchdown);
      }
      if (events.crashed) {
        audio.crash();
        mission.finished = true;
        finishSortie();
      }
      lastEvents = events;
    }
    mission.elapsed = time - mission.startedAt;

    // Objective fly-throughs that are not landings.
    const event = updateMission(mission, plane, null, time);
    if (event === 'ring') audio.ring();
    if (event === 'beacon') audio.beacon();
    if (plane.stalled && time - stallWarnedAt > 1.4) {
      audio.stall();
      stallWarnedAt = time;
    }
    // The sortie ends when the plane settles after a scored landing, or a
    // few seconds after it whatever the pilot does; a crash ends it at once
    // (handled in the substeps above).
    if (mission.finished) {
      if (finishAt < 0) finishAt = time;
      if ((plane.onGround && plane.speed < 0.5) || time - finishAt > 6) finishSortie();
    }
    audio.update(plane.throttle, plane.speed, plane.onGround);
    return lastEvents;
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function planeModelMatrix() {
    const q = quatToMat4(planeQuaternion(plane));
    const t = mat4Translation(plane.position[0], plane.position[1], plane.position[2]);
    return mat4Multiply(t, q);
  }

  function render(aspect, frameDt = 1 / 60) {
    let view;
    let projection;
    if (screen === SCREEN_TITLE) {
      const centre = [RUNWAY.centerX - RUNWAY.length / 2 + 60, RUNWAY.elevation + 2, RUNWAY.centerZ];
      const cam = camera.orbit(centre, time);
      view = mat4LookAt(cam.eye, cam.target, cam.up);
      projection = mat4Perspective(cam.fov, aspect, 0.5, 9000);
    } else {
      const cam = cameraMode === CAMERA_COCKPIT && screen !== SCREEN_RESULT
        ? camera.cockpit(plane)
        : camera.chase(plane, Math.min(0.5, Math.max(0.001, frameDt)));
      view = mat4LookAt(cam.eye, cam.target, cam.up);
      projection = mat4Perspective(cam.fov, aspect, 0.5, 9000);
    }
    const viewProj = mat4Multiply(projection, view);
    renderer.beginFrame(view, projection);
    const identity = mat4Translation(0, 0, 0);
    renderer.draw(meshes.terrain, viewProj, identity);
    renderer.draw(meshes.water, viewProj, identity, { alpha: 0.94 });
    renderer.draw(meshes.props, viewProj, identity);
    renderer.draw(meshes.runway, viewProj, identity);
    renderer.draw(meshes.clouds, viewProj, mat4Translation(cloudDrift % 4800, 0, 0), { alpha: 0.88, emissive: 0.5 });

    // The objectives, lit so the pilot can find them across the whole sky.
    const objective = currentObjective(mission);
    if (screen !== SCREEN_TITLE) {
      for (const obj of mission.sortie.objectives) {
        const isCurrent = obj === objective;
        if (obj.kind === 'ring') {
          // The torus is built lying flat; stand it up and aim its face along
          // the direction the pilot flies through it.
          const model = mat4Multiply(
            mat4Translation(obj.position[0], obj.position[1], obj.position[2]),
            mat4Multiply(mat4RotationY(Math.PI - obj.facing), mat4RotationX(Math.PI / 2)),
          );
          const pulse = isCurrent ? 0.55 + 0.3 * Math.sin(time * 4) : 0.12;
          renderer.draw(meshes.ring, viewProj, model, { emissive: isCurrent ? pulse : 0.1 });
        } else if (obj.kind === 'beacon') {
          const model = mat4Translation(obj.position[0], Math.max(heightAt(obj.position[0], obj.position[2]), 0), obj.position[2]);
          renderer.draw(meshes.beacon, viewProj, model, { emissive: isCurrent ? 0.5 : 0.16, alpha: isCurrent ? 0.85 : 0.5 });
        }
      }
    }

    // The plane, unless the pilot is sitting in it.
    if (!(cameraMode === CAMERA_COCKPIT && screen === SCREEN_FLYING)) {
      const model = planeModelMatrix();
      renderer.draw(meshes.plane, viewProj, model);
      const propModel = mat4Multiply(
        model,
        mat4Multiply(
          mat4Translation(PROPELLER_AT[0], PROPELLER_AT[1], PROPELLER_AT[2]),
          mat4RotationZ(plane.propSpin * 6),
        ),
      );
      // mat4RotationZ is about the model's z axis; the prop spins in its plane.
      renderer.draw(meshes.propeller, viewProj, propModel, { alpha: plane.throttle > 0.04 || plane.speed > 2 ? 0.85 : 1 });
    }
    return { view, projection };
  }

  function hudState() {
    return {
      screen,
      plane,
      mission,
      cameraMode,
      time: mission.elapsed,
      now: time,
      best,
      wind: windNow(),
      sorties: SORTIES,
      selectedSortie: sortieIndex,
      groundHeight: groundUnder(plane),
      banner,
      bannerUntil,
      showHints: screen === SCREEN_FLYING && mission.elapsed < 14,
    };
  }

  function selectSortie(index) {
    sortieIndex = Math.max(0, Math.min(SORTIES.length - 1, index));
  }

  return {
    step,
    render,
    hudState,
    startSortie,
    selectSortie,
    get screen() { return screen; },
    get plane() { return plane; },
    get mission() { return mission; },
    get best() { return best; },
    setBest(value) { best = value; },
    get cameraMode() { return cameraMode; },
    setCameraMode(mode) { cameraMode = mode; },
    setTime(value) { time = value; },
    get time() { return time; },
  };
}

function mat4RotationZ(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
