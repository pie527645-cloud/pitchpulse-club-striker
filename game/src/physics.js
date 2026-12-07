import { BALL_CFG, PITCH, PLAYER_CFG, TEAMS } from './config.js';
import { resetPositionsForKickoff } from './state.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function norm(dx, dy) {
  const len = Math.hypot(dx, dy);
  return len > 1e-6 ? [dx / len, dy / len, len] : [1, 0, 0];
}

export function getOwner(state) {
  if (!state.ball.ownerId) return null;
  return state.players.find((p) => p.id === state.ball.ownerId) || null;
}

export function findPassTarget(state, passer, aimX, aimY) {
  const mates = state.players.filter((p) => p.team === passer.team && p.id !== passer.id);
  let best = null;
  let bestScore = -Infinity;
  const [ax, ay] = norm(aimX, aimY);

  for (const m of mates) {
    const dx = m.x - passer.x;
    const dy = m.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 24 || dist > 680) continue;
    const dot = (dx * ax + dy * ay) / dist;
    const score = dot * 2.2 - dist / 650 + (m.isGK ? -0.45 : 0);
    if (score > bestScore && dot > 0.15) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

export function kickPass(state, passer, aimX, aimY, powerFrac, audio) {
  const target = findPassTarget(state, passer, aimX, aimY);
  let dirX = aimX;
  let dirY = aimY;
  let speed = BALL_CFG.passSpeedMin + (BALL_CFG.passSpeedMax - BALL_CFG.passSpeedMin) * clamp(powerFrac, 0, 1);

  if (target) {
    const leadT = Math.min(0.45, Math.hypot(target.x - passer.x, target.y - passer.y) / speed);
    const tx = target.x + target.vx * leadT * 0.65;
    const ty = target.y + target.vy * leadT * 0.65;
    const [nx, ny, dist] = norm(tx - state.ball.x, ty - state.ball.y);
    dirX = nx;
    dirY = ny;
    speed = clamp(dist * 1.45 + 170, BALL_CFG.passSpeedMin, BALL_CFG.passSpeedMax);
  } else {
    const [nx, ny] = norm(aimX, aimY);
    dirX = nx;
    dirY = ny;
  }

  state.ball.ownerId = null;
  state.ball.pickupLock.set(passer.id, 0.28);
  state.ball.vx = dirX * speed;
  state.ball.vy = dirY * speed;
  state.ball.vz = powerFrac > 0.55 ? 165 * powerFrac : 28;
  state.ball.spin = 0;
  state.lastTouchTeam = passer.team;
  state.lastTouchPlayerId = passer.id;
  state.stats[passer.team].passes += 1;

  if (passer.team === 'home' && target && !target.isGK) {
    state.controlledId = target.id;
  }
  audio?.kick(0.55 + powerFrac * 0.25);
}

export function kickShot(state, shooter, aimX, aimY, powerFrac, audio) {
  const [nx, ny] = norm(aimX, aimY);
  const pwr = clamp(powerFrac, 0.12, 1);
  const speed = BALL_CFG.shotSpeedMin + (BALL_CFG.shotSpeedMax - BALL_CFG.shotSpeedMin) * pwr;
  const loft = BALL_CFG.shotLoftBase + (BALL_CFG.shotLoftMax - BALL_CFG.shotLoftBase) * pwr;

  // Curl / Magnus spin based on perpendicular aim offset relative to center of target goal
  const goalX = shooter.team === 'home' ? PITCH.x + PITCH.w : PITCH.x;
  const goalCy = PITCH.y + PITCH.h / 2;
  const [gx, gy] = norm(goalX - shooter.x, goalCy - shooter.y);
  const cross = gx * ny - gy * nx;

  state.ball.ownerId = null;
  state.ball.pickupLock.set(shooter.id, 0.35);
  state.ball.vx = nx * speed;
  state.ball.vy = ny * speed;
  state.ball.vz = loft;
  state.ball.spin = cross * 1.85;
  state.lastTouchTeam = shooter.team;
  state.lastTouchPlayerId = shooter.id;
  state.stats[shooter.team].shots += 1;

  const projT = Math.abs(goalX - state.ball.x) / Math.max(80, Math.abs(state.ball.vx));
  const predY = state.ball.y + state.ball.vy * projT;
  if (Math.abs(predY - goalCy) <= PITCH.goalHalfH + 10) {
    state.stats[shooter.team].onTarget += 1;
    state.crowdEnergy = Math.min(1, state.crowdEnergy + 0.38);
  }
  audio?.kick(0.85 + pwr * 0.15);
}

export function triggerTackle(state, player, aimX, aimY) {
  if (player.tackleCooldown > 0 || player.tackleTimer > 0 || player.stamina < 12) return false;
  const [nx, ny] = norm(aimX, aimY);
  player.dirX = nx;
  player.dirY = ny;
  player.vx = nx * PLAYER_CFG.tackleImpulse;
  player.vy = ny * PLAYER_CFG.tackleImpulse;
  player.tackleTimer = 0.24;
  player.tackleCooldown = PLAYER_CFG.tackleCooldown;
  player.stamina = Math.max(0, player.stamina - 14);
  state.stats[player.team].tackles += 1;
  return true;
}

function spawnGoalConfetti(state, scoringTeam) {
  const colorSet = scoringTeam === 'home'
    ? ['#f59e0b', '#fef3c7', '#fbbf24', '#ffffff']
    : ['#38bdf8', '#e0f2fe', '#60a5fa', '#ffffff'];
  const gx = scoringTeam === 'home' ? PITCH.x + PITCH.w - 30 : PITCH.x + 30;
  const gy = PITCH.y + PITCH.h / 2;
  for (let i = 0; i < 65; i++) {
    const angle = state.rand() * Math.PI * 2;
    const spd = 90 + state.rand() * 290;
    state.confetti.push({
      x: gx + (state.rand() - 0.5) * 40,
      y: gy + (state.rand() - 0.5) * 140,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 60,
      size: 4 + state.rand() * 5,
      color: colorSet[Math.floor(state.rand() * colorSet.length)],
      life: 1.8 + state.rand() * 1.1,
    });
  }
}

export function stepPhysics(state, dt, audio) {
  const b = state.ball;

  // Update pickup lockouts
  for (const [pid, t] of b.pickupLock.entries()) {
    if (t - dt <= 0) b.pickupLock.delete(pid);
    else b.pickupLock.set(pid, t - dt);
  }

  // Update net ripples
  state.nets.leftRipple = Math.max(0, state.nets.leftRipple - dt * 1.9);
  state.nets.rightRipple = Math.max(0, state.nets.rightRipple - dt * 1.9);
  state.crowdEnergy = Math.max(0.12, state.crowdEnergy - dt * 0.25);
  state.cameraShake = Math.max(0, state.cameraShake - dt * 3.2);

  // Confetti updates
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const c = state.confetti[i];
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vx *= 0.97;
    c.vy = c.vy * 0.97 + 160 * dt;
    c.life -= dt;
    if (c.life <= 0) state.confetti.splice(i, 1);
  }

  // Player kinematics, stamina & tackle interactions
  for (const p of state.players) {
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);

    if (p.tackleTimer > 0) {
      p.tackleTimer = Math.max(0, p.tackleTimer - dt);
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const minX = PITCH.x - 16;
    const maxX = PITCH.x + PITCH.w + 16;
    const minY = PITCH.y - 16;
    const maxY = PITCH.y + PITCH.h + 16;
    p.x = clamp(p.x, minX, maxX);
    p.y = clamp(p.y, minY, maxY);

    const speed = Math.hypot(p.vx, p.vy);
    p.stride += speed * dt * 0.08;

    if (p.sprint && speed > 40) {
      p.stamina = Math.max(0, p.stamina - PLAYER_CFG.staminaDrainPerSec * dt);
      if (p.stamina <= 1) p.sprint = false;
    } else if (speed > 20) {
      p.stamina = Math.min(100, p.stamina + PLAYER_CFG.staminaRecoverWalk * dt);
    } else {
      p.stamina = Math.min(100, p.stamina + PLAYER_CFG.staminaRecoverIdle * dt);
    }
  }

  // Soft player-player separation
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i];
      const pl = state.players[j];
      const dx = pl.x - a.x;
      const dy = pl.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = PLAYER_CFG.radius * 1.95;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        pl.x += nx * push;
        pl.y += ny * push;
      }
    }
  }

  // Ball possession or free flight
  const owner = getOwner(state);
  if (owner) {
    state.stats[owner.team].possTicks += 1;
    b.x = owner.x + owner.dirX * (PLAYER_CFG.radius + 7);
    b.y = owner.y + owner.dirY * (PLAYER_CFG.radius + 7);
    b.z = 0;
    b.vx = owner.vx;
    b.vy = owner.vy;
    b.vz = 0;
    b.rollAngle += Math.hypot(owner.vx, owner.vy) * dt * 0.14;

    // Dispossession from opponent tackle or close press
    for (const opp of state.players) {
      if (opp.team === owner.team || opp.stunTimer > 0) continue;
      const d = Math.hypot(opp.x - b.x, opp.y - b.y);
      const stealDist = opp.tackleTimer > 0 ? 27 : (opp.isGK ? 26 : 19);
      if (d < stealDist) {
        b.pickupLock.set(owner.id, 0.55);
        b.ownerId = opp.id;
        owner.stunTimer = 0.42;
        state.lastTouchTeam = opp.team;
        state.lastTouchPlayerId = opp.id;
        if (opp.team === 'home' && !opp.isGK) state.controlledId = opp.id;
        audio?.kick(0.45);
        break;
      }
    }
  } else {
    // 3D Magnus curve when ball is airborne
    if (b.z > 2 && Math.abs(b.spin) > 0.01) {
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 20) {
        b.vx += -b.vy * b.spin * 0.42 * dt;
        b.vy += b.vx * b.spin * 0.42 * dt;
      }
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    if (b.z > 0 || b.vz > 0) {
      b.vz -= BALL_CFG.gravity * dt;
      b.vx *= Math.exp(-BALL_CFG.airDrag * dt);
      b.vy *= Math.exp(-BALL_CFG.airDrag * dt);
      if (b.z <= 0) {
        b.z = 0;
        if (Math.abs(b.vz) > 48) {
          b.vz = -b.vz * BALL_CFG.bounceRestitution;
        } else {
          b.vz = 0;
        }
      }
    } else {
      const f = Math.exp(-BALL_CFG.grassFriction * dt);
      b.vx *= f;
      b.vy *= f;
    }

    b.rollAngle += Math.hypot(b.vx, b.vy) * dt * 0.14;

    // Motion ribbon for high-speed balls
    const ballSpeed = Math.hypot(b.vx, b.vy);
    if (ballSpeed > 320 || b.z > 14) {
      b.trail.push({ x: b.x, y: b.y, z: b.z, alpha: 0.7 });
      if (b.trail.length > 14) b.trail.shift();
    }
    for (let i = b.trail.length - 1; i >= 0; i--) {
      b.trail[i].alpha -= dt * 2.8;
      if (b.trail[i].alpha <= 0) b.trail.splice(i, 1);
    }

    // Check goalpost & goal-line physics
    const cy = PITCH.y + PITCH.h / 2;
    const goalTop = cy - PITCH.goalHalfH;
    const goalBot = cy + PITCH.goalHalfH;
    const inGoalMouthY = b.y > goalTop + BALL_CFG.radius * 0.5 && b.y < goalBot - BALL_CFG.radius * 0.5;
    const underCrossbar = b.z < PITCH.goalHeightZ;

    // Left / Right Goalpost collisions
    const posts = [
      { x: PITCH.x, y: goalTop },
      { x: PITCH.x, y: goalBot },
      { x: PITCH.x + PITCH.w, y: goalTop },
      { x: PITCH.x + PITCH.w, y: goalBot },
    ];
    for (const post of posts) {
      const dx = b.x - post.x;
      const dy = b.y - post.y;
      const dist = Math.hypot(dx, dy);
      const minD = BALL_CFG.radius + 5;
      if (dist < minD && b.z <= PITCH.goalHeightZ + 4) {
        const [nx, ny] = norm(dx, dy);
        b.x = post.x + nx * minD;
        b.y = post.y + ny * minD;
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
          b.vx = (b.vx - 2 * dot * nx) * BALL_CFG.postRestitution;
          b.vy = (b.vy - 2 * dot * ny) * BALL_CFG.postRestitution;
          state.cameraShake = Math.max(state.cameraShake, 0.35);
          audio?.postClang();
        }
      }
    }

    // Goal detection!
    if (state.screen === 'playing' && inGoalMouthY && underCrossbar) {
      if (b.x < PITCH.x - 4) {
        state.nets.leftRipple = 1.0;
        state.nets.leftHitY = b.y;
        triggerGoal(state, 'away', audio);
        return;
      }
      if (b.x > PITCH.x + PITCH.w + 4) {
        state.nets.rightRipple = 1.0;
        state.nets.rightHitY = b.y;
        triggerGoal(state, 'home', audio);
        return;
      }
    }

    // Keep ball inside stadium perimeter walls (fast arcade flow without dead stoppages)
    if (!inGoalMouthY || !underCrossbar) {
      if (b.x < PITCH.x + BALL_CFG.radius) {
        b.x = PITCH.x + BALL_CFG.radius;
        b.vx = Math.abs(b.vx) * 0.72;
      } else if (b.x > PITCH.x + PITCH.w - BALL_CFG.radius) {
        b.x = PITCH.x + PITCH.w - BALL_CFG.radius;
        b.vx = -Math.abs(b.vx) * 0.72;
      }
    } else {
      // Ball inside net cage during goal celebration
      if (b.x < PITCH.x - PITCH.goalDepth + BALL_CFG.radius) {
        b.x = PITCH.x - PITCH.goalDepth + BALL_CFG.radius;
        b.vx = Math.abs(b.vx) * 0.25;
      } else if (b.x > PITCH.x + PITCH.w + PITCH.goalDepth - BALL_CFG.radius) {
        b.x = PITCH.x + PITCH.w + PITCH.goalDepth - BALL_CFG.radius;
        b.vx = -Math.abs(b.vx) * 0.25;
      }
      if (b.y < goalTop + BALL_CFG.radius) {
        b.y = goalTop + BALL_CFG.radius;
        b.vy = Math.abs(b.vy) * 0.35;
      } else if (b.y > goalBot - BALL_CFG.radius) {
        b.y = goalBot - BALL_CFG.radius;
        b.vy = -Math.abs(b.vy) * 0.35;
      }
    }

    if (b.y < PITCH.y + BALL_CFG.radius) {
      b.y = PITCH.y + BALL_CFG.radius;
      b.vy = Math.abs(b.vy) * 0.74;
    } else if (b.y > PITCH.y + PITCH.h - BALL_CFG.radius) {
      b.y = PITCH.y + PITCH.h - BALL_CFG.radius;
      b.vy = -Math.abs(b.vy) * 0.74;
    }

    // Pickup / goalkeeper save check when ball is playable
    if (state.screen === 'playing' && b.z <= PLAYER_CFG.maxPickupZ + 8) {
      let bestPicker = null;
      let bestDist = Infinity;
      for (const p of state.players) {
        if (b.pickupLock.has(p.id) || p.stunTimer > 0) continue;
        const reachZ = p.isGK ? 38 : PLAYER_CFG.maxPickupZ;
        if (b.z > reachZ) continue;
        const d = Math.hypot(p.x - b.x, p.y - b.y);
        const radius = p.isGK ? PLAYER_CFG.pickupDist + 7 : PLAYER_CFG.pickupDist;
        if (d < radius && d < bestDist) {
          bestDist = d;
          bestPicker = p;
        }
      }
      if (bestPicker) {
        const highShot = Math.hypot(b.vx, b.vy) > 540;
        if (bestPicker.isGK && highShot) {
          // Dramatic parry away from goal!
          const parryDir = bestPicker.team === 'home' ? 1 : -1;
          b.vx = parryDir * 330;
          b.vy = (b.y < PITCH.y + PITCH.h / 2 ? -1 : 1) * 260;
          b.vz = 110;
          b.pickupLock.set(bestPicker.id, 0.35);
          state.crowdEnergy = Math.min(1, state.crowdEnergy + 0.35);
          audio?.kick(0.75);
        } else {
          b.ownerId = bestPicker.id;
          b.vz = 0;
          state.lastTouchTeam = bestPicker.team;
          state.lastTouchPlayerId = bestPicker.id;
          if (bestPicker.team === 'home' && !bestPicker.isGK) {
            state.controlledId = bestPicker.id;
          }
        }
      }
    }
  }
}

function triggerGoal(state, scoringTeam, audio) {
  state.score[scoringTeam] += 1;
  state.screen = 'goal';
  state.goalTeam = scoringTeam;
  state.goalTimer = 2.4;
  state.crowdEnergy = 1.0;
  state.cameraShake = 0.65;

  const lastPlayer = state.players.find((p) => p.id === state.lastTouchPlayerId);
  const scorer = lastPlayer && lastPlayer.team === scoringTeam
    ? lastPlayer.name
    : TEAMS[scoringTeam].names[5];
  state.goalScorer = scorer;
  state.events.push({
    team: scoringTeam,
    scorer,
    clockSec: Math.ceil(state.clockSec),
  });
  spawnGoalConfetti(state, scoringTeam);
  audio?.crowdRoar(1.1, 2.4);
  audio?.whistle(false);
}

export function stepGoalCelebration(state, dt) {
  state.goalTimer -= dt;
  stepPhysics(state, dt, null);
  if (state.goalTimer <= 0) {
    state.screen = 'playing';
    const concedeTeam = state.goalTeam === 'home' ? 'away' : 'home';
    state.goalTeam = null;
    resetPositionsForKickoff(state, concedeTeam);
  }
}
