import { DIFFICULTY, FORMATION_6V6, PITCH, TEAMS } from './config.js';

function makeSpectators(rand) {
  const specs = [];
  const colorsHome = ['#f59e0b', '#fbbf24', '#fef3c7', '#334155', '#e2e8f0'];
  const colorsAway = ['#38bdf8', '#7dd3fc', '#e0f2fe', '#1e293b', '#f8fafc'];
  // Top and bottom grandstands
  for (let side of [-1, 1]) {
    const baseY = side < 0 ? 30 : PITCH.y + PITCH.h + 42;
    for (let row = 0; row < 2; row++) {
      const y = baseY + row * side * 14;
      for (let x = PITCH.x - 16; x <= PITCH.x + PITCH.w + 16; x += 15) {
        const isHomeZone = x < PITCH.x + PITCH.w * 0.52;
        const palette = isHomeZone ? colorsHome : colorsAway;
        specs.push({
          x: x + (rand() - 0.5) * 4,
          y: y + (rand() - 0.5) * 2,
          color: palette[Math.floor(rand() * palette.length)],
          phase: rand() * Math.PI * 2,
          hasFlag: rand() < 0.16,
          team: isHomeZone ? 'home' : 'away',
        });
      }
    }
  }
  return specs;
}

function makeNetGrid() {
  return {
    leftRipple: 0,
    leftHitY: PITCH.y + PITCH.h / 2,
    rightRipple: 0,
    rightHitY: PITCH.y + PITCH.h / 2,
  };
}

function createTeamPlayers(teamKey) {
  const cx = PITCH.x + PITCH.w / 2;
  const cy = PITCH.y + PITCH.h / 2;
  const dir = teamKey === 'home' ? 1 : -1;
  const halfW = PITCH.w / 2;
  return FORMATION_6V6.map((slot, idx) => {
    const homeX = teamKey === 'home'
      ? PITCH.x + slot.nx * halfW
      : PITCH.x + PITCH.w - slot.nx * halfW;
    const homeY = PITCH.y + slot.ny * PITCH.h;
    return {
      id: `${teamKey}-${idx}`,
      team: teamKey,
      number: idx === 0 ? 1 : idx * 2 + (teamKey === 'home' ? 1 : 0),
      name: TEAMS[teamKey].names[idx],
      role: slot.role,
      isGK: slot.role === 'GK',
      homeX,
      homeY,
      x: idx === 5 ? cx - dir * 18 : homeX,
      y: idx === 5 ? cy : homeY,
      vx: 0,
      vy: 0,
      dirX: dir,
      dirY: 0,
      stamina: 100,
      sprint: false,
      tackleTimer: 0,
      tackleCooldown: 0,
      stunTimer: 0,
      stride: 0,
      aiDelay: 0,
    };
  });
}

export function createMatchState(rand, options = {}) {
  const durationSec = options.durationSec ?? 120;
  const difficulty = options.difficulty ?? 'pro';
  const diffCfg = DIFFICULTY[difficulty] ?? DIFFICULTY.pro;

  const players = [
    ...createTeamPlayers('home'),
    ...createTeamPlayers('away'),
  ];

  return {
    screen: 'title',
    difficulty,
    diffCfg,
    durationSec,
    clockSec: durationSec,
    half: 1,
    score: { home: 0, away: 0 },
    controlledId: 'home-5',
    lastTouchTeam: 'home',
    lastTouchPlayerId: 'home-5',
    goalTimer: 0,
    goalTeam: null,
    goalScorer: '',
    kickoffFreeze: 0,
    crowdEnergy: 0.15,
    cameraShake: 0,
    chargeTime: 0,
    isChargingShot: false,
    passHoldTime: 0,
    ball: {
      x: PITCH.x + PITCH.w / 2,
      y: PITCH.y + PITCH.h / 2,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
      rollAngle: 0,
      ownerId: null,
      pickupLock: new Map(),
      trail: [],
    },
    players,
    spectators: makeSpectators(rand),
    nets: makeNetGrid(),
    confetti: [],
    stats: {
      home: { shots: 0, onTarget: 0, passes: 0, tackles: 0, possTicks: 0 },
      away: { shots: 0, onTarget: 0, passes: 0, tackles: 0, possTicks: 0 },
    },
    events: [],
    rand,
  };
}

export function resetPositionsForKickoff(state, kickoffTeam = 'home') {
  const cx = PITCH.x + PITCH.w / 2;
  const cy = PITCH.y + PITCH.h / 2;

  for (const p of state.players) {
    const dir = p.team === 'home' ? 1 : -1;
    p.vx = 0;
    p.vy = 0;
    p.dirX = dir;
    p.dirY = 0;
    p.tackleTimer = 0;
    p.stunTimer = 0;
    p.stamina = Math.min(100, p.stamina + 22);

    if (p.role === 'ST') {
      if (p.team === kickoffTeam) {
        p.x = cx - dir * 16;
        p.y = cy;
      } else {
        p.x = cx - dir * 88;
        p.y = cy;
      }
    } else {
      p.x = p.homeX;
      p.y = p.homeY;
    }
  }

  state.ball.x = cx;
  state.ball.y = cy;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.spin = 0;
  state.ball.ownerId = null;
  state.ball.pickupLock.clear();
  state.ball.trail = [];
  state.controlledId = 'home-5';
  state.kickoffFreeze = 0.7;
}
