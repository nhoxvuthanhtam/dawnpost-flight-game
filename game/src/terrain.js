// The archipelago: one analytic height function shapes everything — the mesh
// the pilot sees, the ground the flight model collides with, and where the
// trees, the town and the runway sit. Islands are broad gaussian swells broken
// up by fractal noise; Kestrel Field's plateau is blended flat so the runway
// always sits on level ground.

import { PALETTE, RUNWAY, WORLD } from './config.js';
import { createBuilder } from './geometry.js';
import { clamp, smoothstep } from './math.js';
import { createNoise2D, createRandom } from './noise.js';

const noise = createNoise2D(1379);
const detail = createNoise2D(9241);

/** The islands: centre, radius of the swell, and peak height above the sea. */
export const ISLANDS = [
  { x: -300, z: 200, radius: 1250, height: 168 }, // the main island, Kestrel Island
  { x: 1550, z: -1250, radius: 760, height: 128 }, // Gull Island, north-east
  { x: -1550, z: 1450, radius: 700, height: 112 }, // Low Island, south-west
  { x: -1650, z: -1350, radius: 560, height: 88 }, // Pine Island, north-west
  { x: 1650, z: 1350, radius: 520, height: 76 }, // Far Island, south-east
  { x: 300, z: -2050, radius: 330, height: 46 }, // a northern islet
  { x: -350, z: 2150, radius: 300, height: 38 }, // a southern islet
];

/** How far the runway's flat plateau reaches, in metres from the runway centre. */
const PLATEAU_RADIUS = 980;

/** Raw island height before the plateau blend: sea floor, swells and detail. */
function baseHeight(x, z) {
  let h = -14; // the sea floor, well under the waves
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d2 = (dx * dx + dz * dz) / (island.radius * island.radius);
    if (d2 < 4) {
      const swell = Math.exp(-d2 * 1.8);
      const ridge = 1 + 0.38 * noise.fbm(x * 0.0016 + island.x * 0.01, z * 0.0016, 3);
      h = Math.max(h, island.height * swell * ridge - 10);
    }
  }
  if (h > -6) {
    // Rolling detail on anything near or above the waterline.
    h += detail.fbm(x * 0.006, z * 0.006, 4) * 13 * smoothstep(-4, 26, h);
    h += detail.fbm(x * 0.028, z * 0.028, 2) * 2.2 * smoothstep(2, 20, h);
  }
  return h;
}

/** The ground height at a point, with the airfield plateau blended in. */
export function heightAt(x, z) {
  const raw = baseHeight(x, z);
  const dx = x - RUNWAY.centerX;
  const dz = z - RUNWAY.centerZ;
  const dist = Math.hypot(dx, dz);
  const blend = smoothstep(PLATEAU_RADIUS, PLATEAU_RADIUS * 0.42, dist);
  return raw + (RUNWAY.elevation - raw) * blend;
}

/** The ground normal at a point, from finite differences of heightAt. */
export function groundNormal(x, z) {
  const e = 3;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  const n = [-hx / (2 * e), 1, -hz / (2 * e)];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

/** True when the point is on the runway strip itself (for landing checks). */
export function onRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.centerX) <= RUNWAY.length / 2 &&
    Math.abs(z - RUNWAY.centerZ) <= RUNWAY.width / 2 + 4
  );
}

/** Terrain colour at a vertex: by height, slope and a noise break-up. */
function terrainColor(x, z, h, slope) {
  const mottle = 0.92 + 0.16 * (detail.noise(x * 0.02, z * 0.02) * 0.5 + 0.5);
  let c;
  if (h < 1.2) c = PALETTE.sand;
  else if (slope > 0.62) c = PALETTE.rock;
  else if (h > 118) c = PALETTE.snow;
  else if (h > 62) c = PALETTE.forest;
  else if (h > 26) c = PALETTE.grass;
  else c = PALETTE.meadow;
  // The plateau reads as a mown airfield: paler, yellower grass.
  const dx = x - RUNWAY.centerX;
  const dz = z - RUNWAY.centerZ;
  if (Math.hypot(dx, dz) < PLATEAU_RADIUS * 0.8 && h > 2) {
    c = [0.58, 0.62, 0.32];
  }
  return [c[0] * mottle, c[1] * mottle, c[2] * mottle];
}

/** Build the terrain mesh: a smooth-shaded grid with per-vertex colour. */
export function buildTerrainMesh(segments = 120) {
  const size = WORLD.size;
  const positions = [];
  const normals = [];
  const colors = [];
  const index = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      const x = -WORLD.half + (i / segments) * size;
      const z = -WORLD.half + (j / segments) * size;
      const h = heightAt(x, z);
      const n = groundNormal(x, z);
      const slope = 1 - n[1];
      positions.push(x, h, z);
      normals.push(n[0], n[1], n[2]);
      const c = terrainColor(x, z, h, slope);
      colors.push(c[0], c[1], c[2]);
    }
  }
  const row = segments + 1;
  for (let j = 0; j < segments; j += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    index: new Uint32Array(index),
    vertexCount: positions.length / 3,
  };
}

/** The sea: one large plane a breath above the sea floor, drawn after the terrain. */
export function buildWaterMesh() {
  const s = WORLD.half + 900;
  const y = 0;
  return {
    positions: new Float32Array([-s, y, -s, s, y, -s, s, y, s, -s, y, s]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    colors: new Float32Array([
      ...PALETTE.seaDeep, ...PALETTE.sea, ...PALETTE.seaDeep, ...PALETTE.sea,
    ]),
    index: new Uint32Array([0, 2, 1, 0, 3, 2]),
    vertexCount: 4,
  };
}

/** Everything standing on the ground: pines, the harbour town, the lighthouse. */
export function buildPropsMesh() {
  const b = createBuilder();
  const rand = createRandom(5150);
  const trunk = [0.36, 0.26, 0.18];
  const pine = PALETTE.forest;
  const pineLight = [0.28, 0.46, 0.26];

  // Pines: scattered where the ground is gentle, green and clear of the field.
  let placed = 0;
  let guard = 0;
  while (placed < 420 && guard < 6000) {
    guard += 1;
    const x = (rand() * 2 - 1) * WORLD.half * 0.96;
    const z = (rand() * 2 - 1) * WORLD.half * 0.96;
    const h = heightAt(x, z);
    if (h < 4 || h > 96) continue;
    if (groundNormal(x, z)[1] < 0.86) continue;
    if (Math.hypot(x - RUNWAY.centerX, z - RUNWAY.centerZ) < 300) continue;
    const s = 0.8 + rand() * 0.9;
    b.box([x, h + 1.6 * s, z], [0.7 * s, 3.4 * s, 0.7 * s], trunk);
    b.cone([x, h + 2.6 * s, z], 3.4 * s, 7.5 * s, rand() > 0.5 ? pine : pineLight, 6);
    b.cone([x, h + 6.4 * s, z], 2.3 * s, 5.4 * s, pine, 6);
    placed += 1;
  }

  // The harbour town of Port Kestrel: a grid of gabled houses south of the field,
  // cream and terracotta boxes with dark roofs, around a small quay.
  const townX = -980;
  const townZ = 760;
  const walls = [[0.92, 0.86, 0.74], [0.88, 0.72, 0.58], [0.80, 0.82, 0.78], [0.94, 0.78, 0.62]];
  const roofs = [[0.62, 0.30, 0.20], [0.42, 0.36, 0.34], [0.55, 0.38, 0.26]];
  for (let gx = 0; gx < 6; gx += 1) {
    for (let gz = 0; gz < 4; gz += 1) {
      if (rand() < 0.18) continue;
      const x = townX + gx * 46 + (rand() - 0.5) * 10;
      const z = townZ + gz * 46 + (rand() - 0.5) * 10;
      const h = heightAt(x, z);
      if (h < 1) continue;
      const w = 13 + rand() * 7;
      const d = 11 + rand() * 6;
      const height = 6 + rand() * 5;
      const yaw = (rand() - 0.5) * 0.24;
      b.box([x, h + height / 2, z], [w, height, d], walls[Math.floor(rand() * walls.length)], yaw);
      b.frustum([x, h + height + 1.8, z], [w * 0.62, d * 0.62], [0.8, 0.8], 3.6, roofs[Math.floor(rand() * roofs.length)], yaw);
    }
  }

  // The lighthouse on the main island's eastern point: white tower, red bands,
  // a lamp room that catches the dawn.
  const lhX = 760;
  const lhZ = 420;
  const lhBase = Math.max(heightAt(lhX, lhZ), 2);
  b.cylinder([lhX, lhBase + 9, lhZ], 4.6, 18, [0.94, 0.93, 0.90], 10);
  b.cylinder([lhX, lhBase + 8, lhZ], 4.75, 3.4, [0.78, 0.24, 0.18], 10);
  b.cylinder([lhX, lhBase + 15.5, lhZ], 4.75, 3.0, [0.78, 0.24, 0.18], 10);
  b.cylinder([lhX, lhBase + 19.4, lhZ], 2.6, 2.8, PALETTE.planeDark, 8);
  b.cone([lhX, lhBase + 20.4, lhZ], 3.4, 3.2, [0.78, 0.24, 0.18], 8);

  return b.build();
}

/** The runway strip, its markings and the windsock, as one flat geometry. */
export function buildRunwayMesh() {
  const b = createBuilder();
  const { centerX, centerZ, length, width, elevation } = RUNWAY;
  const y = elevation + 0.22;
  const x0 = centerX - length / 2;
  const x1 = centerX + length / 2;
  const z0 = centerZ - width / 2;
  const z1 = centerZ + width / 2;
  b.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], PALETTE.runway);
  // Centreline dashes.
  const dash = PALETTE.runwayMark;
  for (let x = x0 + 46; x < x1 - 30; x += 62) {
    b.quad([x, y + 0.03, centerZ - 0.8], [x + 30, y + 0.03, centerZ - 0.8], [x + 30, y + 0.03, centerZ + 0.8], [x, y + 0.03, centerZ + 0.8], dash);
  }
  // Threshold bars at both ends.
  for (const endX of [x0 + 8, x1 - 8]) {
    for (let i = -3; i <= 3; i += 1) {
      const zc = centerZ + i * 4.6;
      b.quad([endX - 2.4, y + 0.03, zc - 1.4], [endX + 2.4, y + 0.03, zc - 1.4], [endX + 2.4, y + 0.03, zc + 1.4], [endX - 2.4, y + 0.03, zc + 1.4], dash);
    }
  }
  // Edge lights: small cream posts down both sides.
  for (let x = x0 + 20; x <= x1 - 10; x += 60) {
    for (const zz of [z0 - 3, z1 + 3]) {
      b.box([x, y + 0.7, zz], [0.5, 1.4, 0.5], [1.0, 0.9, 0.6]);
    }
  }
  // The windsock by the threshold: pole and an orange cone lying in the wind.
  const sockX = x0 + 60;
  const sockZ = z1 + 26;
  const sockBase = heightAt(sockX, sockZ);
  b.cylinder([sockX, sockBase + 4, sockZ], 0.22, 8, [0.75, 0.75, 0.78], 6);
  b.cone([sockX, sockBase + 7.6, sockZ], 1.1, 4.6, [0.95, 0.5, 0.16], 6);
  return b.build();
}

/** Cloud puffs: soft flat-shaded blobs that drift slowly over the islands. */
export function buildCloudMesh() {
  const b = createBuilder();
  const rand = createRandom(777);
  const white = [0.99, 0.98, 0.97];
  const shade = [0.94, 0.93, 0.94];
  const centers = [];
  for (let i = 0; i < 18; i += 1) {
    const cx = (rand() * 2 - 1) * 2400;
    const cz = (rand() * 2 - 1) * 2400;
    const cy = 380 + rand() * 200;
    centers.push([cx, cy, cz]);
    const puffs = 4 + Math.floor(rand() * 4);
    for (let p = 0; p < puffs; p += 1) {
      const px = cx + (rand() - 0.5) * 210;
      const pz = cz + (rand() - 0.5) * 120;
      const py = cy + (rand() - 0.5) * 20;
      const s = 34 + rand() * 52;
      b.box([px, py, pz], [s * 1.8, s * 0.32, s], p % 2 ? shade : white);
    }
  }
  const mesh = b.build();
  mesh.centers = centers;
  return mesh;
}

export function clampToWorld(v) {
  return clamp(v, -WORLD.half, WORLD.half);
}
