// The sorties of the dawn post: three scored missions with different goals and
// a free-flight mode. A sortie is a list of objectives flown in order — rings
// to thread, beacons to drop mail at, or one honest circuit and landing — and
// every objective the pilot reaches is worth points toward the sortie score.

import { RUNWAY, SCORE } from './config.js';

/** A sky ring: centre, the yaw it faces, and its radius. Thread it to score. */
function ring(x, y, z, facingDeg) {
  return { kind: 'ring', position: [x, y, z], facing: (facingDeg * Math.PI) / 180, radius: 15 };
}

/** A mail beacon: reach the pillar of light and the post is dropped. */
function beacon(name, x, z, maxAltitude) {
  return { kind: 'beacon', name, position: [x, 0, z], radius: 110, maxAltitude };
}

export const SORTIES = [
  {
    id: 'harbour-rings',
    name: 'Sortie 1 — Harbour Rings',
    brief: 'Thread all seven dawn rings over the bay and the harbour, then land back at Kestrel Field.',
    fuel: 100,
    wind: [1.5, 0.5],
    objectives: [
      ring(-60, 90, -160, 90),
      ring(330, 120, -420, 115),
      ring(690, 105, -260, 160),
      ring(880, 150, 180, 200),
      ring(620, 95, 640, 250),
      ring(60, 80, 700, 290),
      ring(-420, 110, 480, 320),
      { kind: 'land', name: 'Land at Kestrel Field' },
    ],
  },
  {
    id: 'island-post',
    name: 'Sortie 2 — The Island Post',
    brief: 'Carry the mail to four beacons across the archipelago — lighthouse, Gull, the Low Island bay and Pine Point — then come home and land.',
    fuel: 92,
    wind: [3.0, -1.5],
    objectives: [
      beacon('Kestrel Light', 760, 420, 200),
      beacon('Gull Island', 1500, -1150, 260),
      beacon('Low Island Bay', -1500, 1380, 240),
      beacon('Pine Point', -1600, -1280, 240),
      { kind: 'land', name: 'Land at Kestrel Field' },
    ],
  },
  {
    id: 'home-before-dark',
    name: 'Sortie 3 — Home Before Dark',
    brief: 'A short hop with short fuel and a crosswind on the field: climb out, one circuit over the harbour, and put her down gently. Landing quality is the score.',
    fuel: 46,
    wind: [0, -6.5],
    objectives: [
      beacon('Harbour Circuit', -1050, 780, 300),
      { kind: 'land', name: 'Land at Kestrel Field — mind the crosswind' },
    ],
  },
  {
    id: 'free-flight',
    name: 'Free Flight — The Whole Sky',
    brief: 'No post, no clock. Explore the archipelago, practise your landings, and come back in one piece.',
    fuel: 100,
    wind: [1.0, 1.0],
    objectives: [],
  },
];

/** Live progress through one sortie: which objective is current, and the score. */
export function createMission(sortie) {
  return {
    sortie,
    index: 0,
    score: 0,
    ringsFlown: 0,
    beaconsDropped: 0,
    startedAt: 0,
    elapsed: 0,
    finished: false,
    finishReason: '',
    landingQuality: '',
    message: '',
    messageUntil: 0,
  };
}

/** The objective the pilot is flying to now, or null when the sortie is done. */
export function currentObjective(mission) {
  return mission.sortie.objectives[mission.index] ?? null;
}

/** Distance in metres from the plane to an objective's heart. */
export function distanceTo(plane, objective) {
  const p = objective.position;
  const dx = plane.position[0] - p[0];
  const dz = plane.position[2] - p[2];
  if (objective.kind === 'ring') {
    const dy = plane.position[1] - p[1];
    return Math.hypot(dx, dy, dz);
  }
  return Math.hypot(dx, dz);
}

/**
 * Check the plane against the current objective; called every step.
 * Returns an event name ('ring', 'beacon', 'landed', null) for sound and banners.
 */
export function updateMission(mission, plane, touchdown, now) {
  const objective = currentObjective(mission);
  if (!objective || mission.finished) return null;
  if (objective.kind === 'ring') {
    if (distanceTo(plane, objective) < objective.radius + 4 && !plane.onGround) {
      mission.index += 1;
      mission.ringsFlown += 1;
      mission.score += SCORE.ring;
      mission.message = `Ring ${mission.ringsFlown} — clean through. +${SCORE.ring}`;
      mission.messageUntil = now + 2.6;
      return 'ring';
    }
  } else if (objective.kind === 'beacon') {
    if (distanceTo(plane, objective) < objective.radius && plane.position[1] < objective.maxAltitude && !plane.onGround) {
      mission.index += 1;
      mission.beaconsDropped += 1;
      mission.score += SCORE.beacon;
      mission.message = `Mail away over ${objective.name}. +${SCORE.beacon}`;
      mission.messageUntil = now + 2.6;
      return 'beacon';
    }
  } else if (objective.kind === 'land') {
    if (touchdown && touchdown.onRunway) {
      mission.landingQuality = touchdown.quality;
      let gained = SCORE.landingBase;
      if (touchdown.quality === 'smooth') gained += SCORE.smoothLandingBonus;
      if (touchdown.quality === 'firm') gained += SCORE.firmLandingBonus;
      mission.score += gained;
      mission.finished = true;
      mission.finishReason = `Down and safe — a ${touchdown.quality} landing. +${gained}`;
      return 'landed';
    }
  }
  return null;
}

/** In free flight a good runway landing still ends the outing, with its grade. */
export function freeFlightLanded(mission, touchdown) {
  if (mission.sortie.id !== 'free-flight' || !touchdown || !touchdown.onRunway) return false;
  mission.landingQuality = touchdown.quality;
  mission.finished = true;
  mission.finishReason = `Down and safe — a ${touchdown.quality} landing, just for the joy of it.`;
  return true;
}

/** The runway's centre, for the "come home" arrow when the goal is to land. */
export function homePosition() {
  return [RUNWAY.centerX, RUNWAY.elevation, RUNWAY.centerZ];
}
