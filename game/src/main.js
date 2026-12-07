import { DIFFICULTY, PITCH, PLAYER_CFG, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudioEngine } from './audio.js';
import { createMatchState, resetPositionsForKickoff } from './state.js';
import { getOwner, kickPass, kickShot, stepGoalCelebration, stepPhysics, triggerTackle } from './physics.js';
import { stepAI } from './ai.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261207;

const canvas = document.getElementById('pitch');
const elScoreHome = document.getElementById('score-home');
const elScoreAway = document.getElementById('score-away');
const elHalf = document.getElementById('half-label');
const elClock = document.getElementById('match-clock');
const elTitle = document.getElementById('overlay-title');
const elPause = document.getElementById('overlay-pause');
const elFulltime = document.getElementById('overlay-fulltime');
const elGoalBanner = document.getElementById('goal-banner');
const elGoalSub = document.getElementById('goal-sub');
const elFtHeadline = document.getElementById('ft-headline');
const elFtScore = document.getElementById('ft-score');
const elFtStats = document.getElementById('ft-stats');
const elSelDifficulty = document.getElementById('sel-difficulty');
const elSelDuration = document.getElementById('sel-duration');
const elSrStatus = document.getElementById('sr-status');
const btnSound = document.getElementById('btn-sound');
const btnPause = document.getElementById('btn-pause');

const audio = createAudioEngine();
const input = createInput(canvas);
const renderer = createRenderer(canvas);
let state = createMatchState(createRandom(seed), {
  difficulty: elSelDifficulty.value,
  durationSec: Number(elSelDuration.value),
});

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function showOverlay(which) {
  elTitle.classList.toggle('visible', which === 'title');
  elTitle.classList.toggle('hidden', which !== 'title');
  elPause.classList.toggle('hidden', which !== 'paused');
  elFulltime.classList.toggle('hidden', which !== 'fulltime');
}

function updateHud() {
  elScoreHome.textContent = String(state.score.home);
  elScoreAway.textContent = String(state.score.away);
  elClock.textContent = formatClock(state.clockSec);
  if (state.screen === 'fulltime') {
    elHalf.textContent = 'FULL TIME';
  } else {
    elHalf.textContent = state.half === 1 ? '1ST HALF' : '2ND HALF';
  }

  if (state.screen === 'goal') {
    elGoalBanner.classList.remove('hidden');
    elGoalBanner.classList.toggle('away-goal', state.goalTeam === 'away');
    const club = state.goalTeam === 'home' ? 'Solaris FC' : 'Cobalt Utd';
    elGoalSub.textContent = `${club} — ${state.goalScorer}`;
  } else {
    elGoalBanner.classList.add('hidden');
  }
}

function populateFulltimeStats() {
  const h = state.stats.home;
  const a = state.stats.away;
  const totalPoss = Math.max(1, h.possTicks + a.possTicks);
  const homePoss = Math.round((h.possTicks / totalPoss) * 100);
  const awayPoss = 100 - homePoss;

  if (state.score.home > state.score.away) elFtHeadline.textContent = 'Solaris FC Wins!';
  else if (state.score.away > state.score.home) elFtHeadline.textContent = 'Cobalt Utd Wins!';
  else elFtHeadline.textContent = 'Honours Even — Draw!';

  elFtScore.textContent = `${state.score.home} - ${state.score.away}`;
  elFtStats.innerHTML = `
    <span class="stat-val">${homePoss}%</span><span class="stat-label">Possession</span><span class="stat-val">${awayPoss}%</span>
    <span class="stat-val">${h.shots}</span><span class="stat-label">Shots</span><span class="stat-val">${a.shots}</span>
    <span class="stat-val">${h.onTarget}</span><span class="stat-label">On Target</span><span class="stat-val">${a.onTarget}</span>
    <span class="stat-val">${h.passes}</span><span class="stat-label">Passes</span><span class="stat-val">${a.passes}</span>
    <span class="stat-val">${h.tackles}</span><span class="stat-label">Tackles</span><span class="stat-val">${a.tackles}</span>
  `;
}

function startNewMatch() {
  audio.unlock();
  const durationSec = Number(elSelDuration.value) || 120;
  const difficulty = elSelDifficulty.value || 'pro';
  state = createMatchState(createRandom(seed + Math.floor(performance.now()) % 10000), {
    difficulty,
    durationSec,
  });
  state.screen = 'playing';
  resetPositionsForKickoff(state, 'home');
  showOverlay(null);
  updateHud();
  audio.whistle(false);
  elSrStatus.textContent = 'Match kicked off.';
}

function finishMatch() {
  state.screen = 'fulltime';
  state.isChargingShot = false;
  populateFulltimeStats();
  showOverlay('fulltime');
  updateHud();
  audio.whistle(true);
  audio.crowdRoar(0.85, 2.2);
  elSrStatus.textContent = `Full time: Solaris ${state.score.home}, Cobalt ${state.score.away}.`;
}

function switchControlledPlayer() {
  const candidates = state.players
    .filter((p) => p.team === 'home' && !p.isGK && p.id !== state.controlledId)
    .sort((a, b) => Math.hypot(a.x - state.ball.x, a.y - state.ball.y) - Math.hypot(b.x - state.ball.x, b.y - state.ball.y));
  if (candidates[0]) state.controlledId = candidates[0].id;
}

function getAimVector(player) {
  const mouse = input.getMouse();
  if (mouse.active) {
    const dx = mouse.x - player.x;
    const dy = mouse.y - player.y;
    if (Math.hypot(dx, dy) > 8) return { x: dx, y: dy };
  }
  return { x: player.dirX || 1, y: player.dirY || 0 };
}

function handleActions() {
  const actions = input.consumeActions();
  for (const act of actions) {
    if (act === 'down:KeyM') {
      const m = audio.setMuted(!audio.isMuted());
      btnSound.textContent = m ? 'Sound: Off' : 'Sound: On';
    }
    if (act === 'down:Enter') {
      if (state.screen === 'title' || state.screen === 'fulltime') startNewMatch();
    }
    if (act === 'down:KeyP' || act === 'down:Escape') {
      if (state.screen === 'playing') {
        state.screen = 'paused';
        showOverlay('paused');
      } else if (state.screen === 'paused') {
        state.screen = 'playing';
        showOverlay(null);
      }
    }
    if (act === 'down:KeyR' && (state.screen === 'playing' || state.screen === 'paused' || state.screen === 'fulltime')) {
      startNewMatch();
    }

    if (state.screen !== 'playing') continue;
    audio.unlock();

    const ctrl = state.players.find((p) => p.id === state.controlledId);
    if (!ctrl) continue;
    const owner = getOwner(state);
    const hasBall = owner?.id === ctrl.id;

    if (act === 'down:KeyQ' || act === 'down:Tab') {
      switchControlledPlayer();
    }

    if (act === 'down:Space' || act === 'down:KeyJ' || act === 'down:MouseRight') {
      if (hasBall) {
        const aim = getAimVector(ctrl);
        kickPass(state, ctrl, aim.x, aim.y, 0.48, audio);
        state.isChargingShot = false;
      } else {
        switchControlledPlayer();
      }
    }

    if (act === 'down:KeyK' || act === 'down:MouseLeft') {
      if (hasBall) {
        state.isChargingShot = true;
        state.chargeTime = 0;
      } else {
        const aim = getAimVector(ctrl);
        triggerTackle(state, ctrl, aim.x, aim.y);
      }
    }

    if (act === 'up:KeyK' || act === 'up:MouseLeft') {
      if (state.isChargingShot) {
        if (hasBall) {
          const aim = getAimVector(ctrl);
          const pwr = Math.min(1, 0.25 + state.chargeTime / 0.65);
          kickShot(state, ctrl, aim.x, aim.y, pwr, audio);
        }
        state.isChargingShot = false;
        state.chargeTime = 0;
      }
    }
  }
}

function stepControlledPlayer(dt) {
  const ctrl = state.players.find((p) => p.id === state.controlledId);
  if (!ctrl || ctrl.tackleTimer > 0 || ctrl.stunTimer > 0) return;

  const mv = input.moveVec();
  const mag = Math.hypot(mv.x, mv.y);
  const owner = getOwner(state);
  const hasBall = owner?.id === ctrl.id;

  if (state.isChargingShot) {
    state.chargeTime += dt;
    if (!hasBall) state.isChargingShot = false;
  }

  ctrl.sprint = input.isSprint() && ctrl.stamina > 3 && mag > 0;
  let maxSpd = ctrl.sprint ? PLAYER_CFG.sprintSpeed : PLAYER_CFG.walkSpeed;
  if (hasBall) maxSpd *= PLAYER_CFG.dribbleFactor;

  if (mag > 0) {
    const nx = mv.x / mag;
    const ny = mv.y / mag;
    ctrl.vx += (nx * maxSpd - ctrl.vx) * Math.min(1, dt * 13);
    ctrl.vy += (ny * maxSpd - ctrl.vy) * Math.min(1, dt * 13);
    ctrl.dirX = nx;
    ctrl.dirY = ny;
  } else {
    ctrl.vx *= 0.78;
    ctrl.vy *= 0.78;
  }
}

function stepSimulation(dt) {
  if (state.screen === 'title') {
    // Live attract-mode 6v6 preview behind title card
    stepAI(state, dt, null);
    stepPhysics(state, dt, null);
    return;
  }
  if (state.screen === 'goal') {
    stepGoalCelebration(state, dt);
    updateHud();
    return;
  }
  if (state.screen !== 'playing') return;

  if (state.kickoffFreeze > 0) {
    state.kickoffFreeze = Math.max(0, state.kickoffFreeze - dt);
  }

  const prevHalf = state.half;
  state.clockSec = Math.max(0, state.clockSec - dt);
  state.half = state.clockSec <= state.durationSec / 2 ? 2 : 1;
  if (prevHalf === 1 && state.half === 2) {
    audio.whistle(false);
    resetPositionsForKickoff(state, 'away');
    elSrStatus.textContent = 'Second half kicked off.';
  }

  if (state.clockSec <= 0) {
    finishMatch();
    return;
  }

  stepControlledPlayer(dt);
  stepAI(state, dt, audio);
  stepPhysics(state, dt, audio);
  updateHud();
}

document.getElementById('btn-kickoff').addEventListener('click', startNewMatch);
document.getElementById('btn-rematch').addEventListener('click', startNewMatch);
document.getElementById('btn-restart-pause').addEventListener('click', startNewMatch);
document.getElementById('btn-resume').addEventListener('click', () => {
  if (state.screen === 'paused') {
    state.screen = 'playing';
    showOverlay(null);
  }
});
btnPause.addEventListener('click', () => {
  if (state.screen === 'playing') {
    state.screen = 'paused';
    showOverlay('paused');
  } else if (state.screen === 'paused') {
    state.screen = 'playing';
    showOverlay(null);
  }
});
btnSound.addEventListener('click', () => {
  audio.unlock();
  const m = audio.setMuted(!audio.isMuted());
  btnSound.textContent = m ? 'Sound: Off' : 'Sound: On';
});

// Expose read-only state handle for automated smoke-test verification
window.__pitchPulse = {
  getState: () => state,
  startNewMatch,
  finishMatch,
  stepFrames: (count) => {
    for (let i = 0; i < count; i++) stepSimulation(STEP);
  },
};

let lastTs = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const delta = Math.min((now - lastTs) / 1000, 0.25);
  lastTs = now;
  accumulator += delta;
  while (accumulator >= STEP) {
    handleActions();
    stepSimulation(STEP);
    accumulator -= STEP;
  }
  renderer.draw(state, input, now / 1000);
}

updateHud();
showOverlay('title');
requestAnimationFrame(frame);
