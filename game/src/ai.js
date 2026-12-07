import { PITCH, PLAYER_CFG } from './config.js';
import { getOwner, kickPass, kickShot, triggerTackle } from './physics.js';

function steerToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    p.vx *= 0.78;
    p.vy *= 0.78;
    return;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  const targetVx = nx * speed;
  const targetVy = ny * speed;
  const blend = Math.min(1, dt * 10);
  p.vx += (targetVx - p.vx) * blend;
  p.vy += (targetVy - p.vy) * blend;
  p.dirX = nx;
  p.dirY = ny;
}

function chooseNearestChasers(players, ball, team) {
  const field = players
    .filter((p) => p.team === team && !p.isGK)
    .map((p) => ({ p, d: Math.hypot(p.x - ball.x, p.y - ball.y) }))
    .sort((a, b) => a.d - b.d);
  return {
    first: field[0]?.p?.id ?? null,
    second: field[1]?.p?.id ?? null,
  };
}

function findForwardMate(state, carrier) {
  const dir = carrier.team === 'home' ? 1 : -1;
  const mates = state.players.filter((p) => p.team === carrier.team && p.id !== carrier.id && !p.isGK);
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const progress = (m.x - carrier.x) * dir;
    const dist = Math.hypot(m.x - carrier.x, m.y - carrier.y);
    if (dist < 60 || dist > 480) continue;
    let nearestOpp = 999;
    for (const o of state.players) {
      if (o.team !== carrier.team) {
        nearestOpp = Math.min(nearestOpp, Math.hypot(o.x - m.x, o.y - m.y));
      }
    }
    const score = progress * 1.1 + nearestOpp * 1.3 - dist * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function stepAI(state, dt, audio) {
  const owner = getOwner(state);
  const diff = state.diffCfg;
  const homeChasers = chooseNearestChasers(state.players, state.ball, 'home');
  const awayChasers = chooseNearestChasers(state.players, state.ball, 'away');
  const cy = PITCH.y + PITCH.h / 2;

  for (const p of state.players) {
    if (p.id === state.controlledId || p.tackleTimer > 0 || p.stunTimer > 0) continue;

    const dir = p.team === 'home' ? 1 : -1;
    const ownGoalX = p.team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
    const targetGoalX = p.team === 'home' ? PITCH.x + PITCH.w : PITCH.x;

    // 1. Goalkeeper tactical positioning & distribution
    if (p.isGK) {
      if (owner?.id === p.id) {
        p.aiDelay += dt;
        if (p.aiDelay > 0.35) {
          p.aiDelay = 0;
          const mate = findForwardMate(state, p);
          const ax = mate ? mate.x - p.x : dir;
          const ay = mate ? mate.y - p.y : (state.rand() - 0.5) * 0.5;
          kickPass(state, p, ax, ay, 0.55, audio);
        }
        continue;
      }
      const clampX = p.team === 'home' ? PITCH.x + 26 : PITCH.x + PITCH.w - 26;
      const trackY = Math.max(cy - PITCH.goalHalfH + 10, Math.min(cy + PITCH.goalHalfH - 10, state.ball.y));
      const ballThreat = Math.abs(state.ball.x - ownGoalX) < 120 && !owner;
      const tx = ballThreat ? state.ball.x : clampX;
      const ty = ballThreat ? state.ball.y : trackY;
      p.sprint = ballThreat && p.stamina > 25;
      steerToward(p, tx, ty, (p.sprint ? PLAYER_CFG.sprintSpeed : PLAYER_CFG.walkSpeed) * 0.96, dt);
      continue;
    }

    // 2. AI ball carrier logic (Away team or teammate on rare brief pickup before switch)
    if (owner?.id === p.id) {
      p.aiDelay += dt;
      const distToGoal = Math.hypot(targetGoalX - p.x, cy - p.y);
      let closeOppDist = 999;
      for (const o of state.players) {
        if (o.team !== p.team) closeOppDist = Math.min(closeOppDist, Math.hypot(o.x - p.x, o.y - p.y));
      }

      if (distToGoal < 255 && (p.aiDelay > diff.reactionDelay || closeOppDist < 60)) {
        const cornerY = cy + (state.rand() < 0.5 ? -1 : 1) * (PITCH.goalHalfH * (0.45 + state.rand() * 0.42));
        const inaccuracy = (1 - diff.shotAccuracy) * (state.rand() - 0.5) * 95;
        kickShot(state, p, targetGoalX - p.x, cornerY + inaccuracy - p.y, 0.58 + state.rand() * 0.34, audio);
        p.aiDelay = 0;
        continue;
      }

      if (closeOppDist < 54 && p.aiDelay > diff.reactionDelay * 1.4) {
        const mate = findForwardMate(state, p);
        if (mate) {
          kickPass(state, p, mate.x - p.x, mate.y - p.y, 0.45, audio);
          p.aiDelay = 0;
          continue;
        }
      }

      p.sprint = p.stamina > 45 && distToGoal > 180;
      const spd = (p.sprint ? PLAYER_CFG.sprintSpeed : PLAYER_CFG.walkSpeed) * PLAYER_CFG.dribbleFactor * diff.aiSpeedScale;
      const laneY = cy + Math.sin(state.clockSec * 1.4 + p.homeY) * 70;
      steerToward(p, targetGoalX - dir * 110, laneY, spd, dt);
      continue;
    }

    // 3. Off-ball positioning: tactical shift + single presser (not ball-chasing swarm)
    const teamHasBall = owner?.team === p.team;
    const chasers = p.team === 'home' ? homeChasers : awayChasers;
    const isPrimaryPresser = chasers.first === p.id;
    const isSecondCover = chasers.second === p.id;

    if (!teamHasBall && isPrimaryPresser) {
      const distBall = Math.hypot(state.ball.x - p.x, state.ball.y - p.y);
      p.sprint = p.stamina > 28 && distBall < 240;
      const spd = (p.sprint ? PLAYER_CFG.sprintSpeed : PLAYER_CFG.walkSpeed) * (p.team === 'away' ? diff.aiSpeedScale : 0.98);
      steerToward(p, state.ball.x, state.ball.y, spd, dt);

      if (p.team === 'away' && owner?.team === 'home' && distBall < 42 && state.rand() < diff.pressAggression * dt * 2.1) {
        triggerTackle(state, p, state.ball.x - p.x, state.ball.y - p.y);
      }
      continue;
    }

    // Support / Cover shape relative to ball
    const ballShiftX = (state.ball.x - (PITCH.x + PITCH.w / 2)) * (teamHasBall ? 0.48 : 0.34);
    const ballShiftY = (state.ball.y - cy) * 0.28;
    let tx = p.homeX + ballShiftX + (teamHasBall ? dir * 95 : -dir * 40);
    let ty = p.homeY + ballShiftY;

    if (!teamHasBall && isSecondCover) {
      // Cut passing lane back toward own goal
      tx = (state.ball.x + ownGoalX) * 0.5;
      ty = (state.ball.y + cy) * 0.5 + (p.homeY - cy) * 0.35;
    }

    tx = Math.max(PITCH.x + 48, Math.min(PITCH.x + PITCH.w - 48, tx));
    ty = Math.max(PITCH.y + 34, Math.min(PITCH.y + PITCH.h - 34, ty));
    p.sprint = false;
    steerToward(p, tx, ty, PLAYER_CFG.walkSpeed * (p.team === 'away' ? diff.aiSpeedScale : 0.96), dt);
  }
}
