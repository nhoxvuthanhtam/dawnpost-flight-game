// DAWNPOST — every tuning number, colour and world constant in one place.
// The world is a square of sea 5,600 m across with an island archipelago in it;
// Kestrel Field, the home runway, sits on a flattened plateau on the main island.

/** The simulation's fixed step, in seconds: the flight model always advances in these. */
export const STEP = 1 / 60;

/** Sea level is y = 0 everywhere; terrain heights are metres above it. */
export const SEA_LEVEL = 0;

/** The world square, centred on the origin: x east, z south, in metres. */
export const WORLD = {
  size: 5600,
  half: 2800,
};

/** Kestrel Field: the home runway. Its long axis runs east-west (along +x). */
export const RUNWAY = {
  centerX: -300,
  centerZ: 260,
  length: 720,
  width: 38,
  headingDeg: 90, // taking off toward the east
  elevation: 14,
};

/** The mail plane, a Kestrel D-1: how it flies, in one block. Speeds are m/s. */
export const PLANE = {
  maxThrust: 14.5, // m/s^2 of acceleration at full throttle, level, sea level
  idleDrag: 0.0026, // parasitic drag: acceleration lost to drag is this times v^2
  inducedDrag: 0.055, // extra drag while turning or pulling
  stallSpeed: 21, // below this the wing stops holding the nose up
  rotateSpeed: 24, // ground speed where a gentle pull lifts the plane off
  maxSpeed: 92, // the airframe's red line; past it drag wins and the frame shakes
  cruiseSpeed: 48,
  pitchRate: 0.95, // rad/s of pitch at full stick, scaled by authority
  rollRate: 2.4, // rad/s of roll at full stick
  yawRate: 0.35, // rad/s of rudder at full pedal
  turnPerBank: 0.55, // how strongly bank becomes turn (rad/s at 45 degrees)
  fuelCapacity: 100, // litres
  fuelBurn: 0.55, // litres a second at full throttle
  fuelBurnIdle: 0.06,
  groundRoll: 0.9, // rolling resistance on the ground
  brakePower: 7.5, // m/s^2 while the brakes are held
};

/** Scoring: what a sortie is worth, and what takes points away. */
export const SCORE = {
  ring: 150,
  beacon: 200,
  landingBase: 300,
  smoothLandingBonus: 200, // touchdown under 1.2 m/s of sink
  firmLandingBonus: 80, // touchdown under 2.6 m/s of sink
  timeBonusPerSecond: 4,
  damagePenalty: 3, // points lost per percent of airframe damage
};

/** The dawn palette: one warm early light over teal sea, used by sky, terrain and HUD. */
export const PALETTE = {
  skyHorizon: [0.98, 0.76, 0.52],
  skyZenith: [0.36, 0.56, 0.78],
  sun: [1.0, 0.83, 0.58],
  sea: [0.13, 0.38, 0.47],
  seaDeep: [0.05, 0.22, 0.33],
  sand: [0.87, 0.76, 0.55],
  grass: [0.42, 0.58, 0.30],
  meadow: [0.55, 0.66, 0.34],
  forest: [0.20, 0.38, 0.22],
  rock: [0.48, 0.44, 0.42],
  snow: [0.93, 0.94, 0.96],
  runway: [0.23, 0.23, 0.25],
  runwayMark: [0.92, 0.92, 0.90],
  planeBody: [0.85, 0.36, 0.16], // dawn orange
  planeTrim: [0.98, 0.87, 0.66], // cream
  planeDark: [0.16, 0.17, 0.20],
  ring: [1.0, 0.72, 0.25],
  ringDone: [0.35, 0.85, 0.45],
  beacon: [0.45, 0.85, 1.0],
  hud: '#ffe9c4',
  hudDim: '#c8b490',
  hudPanel: 'rgba(16, 20, 26, 0.72)',
  hudAccent: '#ffb347',
  hudGood: '#7fe08a',
  hudBad: '#ff7a6b',
};

export const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

/** localStorage key for the best sortie score on this machine. */
export const BEST_KEY = 'dawnpost.best';
