// The Kestrel D-1, the dawn-post plane: a high-wing single-prop mail carrier
// built from flat-shaded boxes — dawn-orange fuselage, cream wing, glasshouse
// canopy you can see the pilot's view through in cockpit mode. Model space:
// nose toward -z, up +y, right wing +x. The propeller is its own mesh so the
// renderer can spin it around the hub.

import { PALETTE } from './config.js';
import { createBuilder } from './geometry.js';

export function buildAircraftMesh() {
  const b = createBuilder();
  const body = PALETTE.planeBody;
  const trim = PALETTE.planeTrim;
  const dark = PALETTE.planeDark;
  const glass = [0.23, 0.36, 0.46];

  // Fuselage in three steps: cowling, cabin, tail boom.
  b.box([0, -0.12, -2.55], [1.42, 1.3, 1.9], body); // engine cowling
  b.box([0, 0, -0.55], [1.72, 1.8, 2.3], body); // cabin block
  b.box([0, 0.34, 1.95], [1.05, 1.05, 2.9], body); // tail boom, rising
  b.box([0, -0.62, -0.4], [1.3, 0.5, 3.4], trim); // belly fairing in cream

  // The glasshouse: a dark canopy set into the cabin top.
  b.box([0, 0.98, -0.75], [1.28, 0.72, 1.7], glass);

  // High wing with orange tips, on two cabane struts.
  b.box([0, 1.32, -0.45], [10.8, 0.2, 2.0], trim);
  b.box([-5.15, 1.32, -0.45], [0.9, 0.22, 2.0], body);
  b.box([5.15, 1.32, -0.45], [0.9, 0.22, 2.0], body);
  b.box([-0.55, 0.95, -0.45], [0.14, 0.8, 0.14], dark);
  b.box([0.55, 0.95, -0.45], [0.14, 0.8, 0.14], dark);
  // Wing struts down to the lower fuselage.
  b.box([-1.9, 0.55, -0.45], [0.12, 1.5, 0.12], dark);
  b.box([1.9, 0.55, -0.45], [0.12, 1.5, 0.12], dark);

  // Tail: horizontal plane and a tall fin with an orange rudder.
  b.box([0, 0.92, 3.35], [3.6, 0.16, 1.15], trim);
  b.box([0, 1.55, 3.3], [0.16, 1.5, 1.25], body);
  b.box([0, 1.5, 3.95], [0.18, 1.1, 0.5], trim);

  // Fixed gear: two sprung legs, boxy wheels, and a tail wheel.
  b.box([-0.95, -1.0, -1.15], [0.16, 1.1, 0.16], dark);
  b.box([0.95, -1.0, -1.15], [0.16, 1.1, 0.16], dark);
  b.box([-0.95, -1.62, -1.15], [0.34, 0.95, 0.95], dark);
  b.box([0.95, -1.62, -1.15], [0.34, 0.95, 0.95], dark);
  b.box([0, -0.28, 3.3], [0.12, 0.7, 0.12], dark);
  b.box([0, -0.72, 3.35], [0.24, 0.55, 0.55], dark);

  // Exhaust stub and a pitot under the left wing: the small flown details.
  b.box([0.5, -0.62, -3.1], [0.22, 0.22, 0.7], dark);
  b.box([-3.4, 1.14, -1.15], [0.07, 0.34, 0.07], dark);

  return b.build();
}

/** The propeller, built around its hub at the origin, in the xy plane. */
export function buildPropellerMesh() {
  const b = createBuilder();
  const blade = [0.25, 0.22, 0.20];
  b.box([0, 0.95, 0], [0.3, 1.75, 0.09], blade);
  b.box([0, -0.95, 0], [0.3, 1.75, 0.09], blade);
  b.box([0, 1.78, 0], [0.32, 0.3, 0.1], PALETTE.ring); // dawn-gold blade tips
  b.box([0, -1.78, 0], [0.32, 0.3, 0.1], PALETTE.ring);
  b.box([0, 0, 0], [0.52, 0.52, 0.42], PALETTE.planeDark); // the hub
  return b.build();
}

/** Where the propeller hub sits in model space, and the pilot's eye. */
export const PROPELLER_AT = [0, -0.05, -3.55];
export const PILOT_EYE = [0, 1.15, -0.55];
