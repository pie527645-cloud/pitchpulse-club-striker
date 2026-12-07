export const STEP = 1 / 60;

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

export const PITCH = {
  x: 110,
  y: 96,
  w: 1060,
  h: 528,
  goalDepth: 36,
  goalHalfH: 66,
  goalHeightZ: 54,
  boxW: 162,
  boxH: 292,
  sixW: 58,
  sixH: 154,
  centerR: 70,
  penaltyDist: 114,
};

export const TEAMS = {
  home: {
    id: 'home',
    code: 'SOL',
    name: 'Solaris FC',
    primary: '#f59e0b',
    secondary: '#1e293b',
    trim: '#fef3c7',
    gkPrimary: '#84cc16',
    names: ['Vega', 'Korsak', 'Mendes', 'Okafor', 'Tanner', 'Alvarez'],
  },
  away: {
    id: 'away',
    code: 'COB',
    name: 'Cobalt Utd',
    primary: '#38bdf8',
    secondary: '#0f172a',
    trim: '#e0f2fe',
    gkPrimary: '#f43f5e',
    names: ['Novak', 'Sato', 'Diallo', 'Bauer', 'Kerr', 'Costa'],
  },
};

// Normalized coordinates across half-pitch width (0 = own goal line, 1 = halfway)
export const FORMATION_6V6 = [
  { role: 'GK', nx: 0.04, ny: 0.50 },
  { role: 'LCB', nx: 0.25, ny: 0.28 },
  { role: 'RCB', nx: 0.25, ny: 0.72 },
  { role: 'LM', nx: 0.52, ny: 0.22 },
  { role: 'RM', nx: 0.52, ny: 0.78 },
  { role: 'ST', nx: 0.80, ny: 0.50 },
];

export const PLAYER_CFG = {
  radius: 14,
  walkSpeed: 215,
  sprintSpeed: 302,
  dribbleFactor: 0.91,
  staminaDrainPerSec: 34,
  staminaRecoverWalk: 17,
  staminaRecoverIdle: 26,
  tackleImpulse: 390,
  tackleCooldown: 0.85,
  pickupDist: 23,
  maxPickupZ: 24,
};

export const BALL_CFG = {
  radius: 8.5,
  gravity: 690,
  grassFriction: 2.35,
  airDrag: 0.38,
  bounceRestitution: 0.62,
  postRestitution: 0.76,
  passSpeedMin: 430,
  passSpeedMax: 690,
  shotSpeedMin: 560,
  shotSpeedMax: 920,
  shotLoftBase: 140,
  shotLoftMax: 310,
};

export const DIFFICULTY = {
  club: { reactionDelay: 0.26, aiSpeedScale: 0.88, shotAccuracy: 0.72, pressAggression: 0.62 },
  pro: { reactionDelay: 0.14, aiSpeedScale: 0.96, shotAccuracy: 0.84, pressAggression: 0.78 },
  elite: { reactionDelay: 0.06, aiSpeedScale: 1.03, shotAccuracy: 0.92, pressAggression: 0.92 },
};
