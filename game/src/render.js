import { CANVAS_H, CANVAS_W, PITCH, TEAMS } from './config.js';
import { findPassTarget, getOwner } from './physics.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function drawStadiumAndStands(state, t) {
    // Deep floodlit stadium bowl
    const grad = ctx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 180, CANVAS_W / 2, CANVAS_H / 2, 780);
    grad.addColorStop(0, '#132a1f');
    grad.addColorStop(0.75, '#0b1522');
    grad.addColorStop(1, '#060b12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle stadium floodlight cones from four corners
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [lx, ly] of [[60, 40], [CANVAS_W - 60, 40], [60, CANVAS_H - 40], [CANVAS_W - 60, CANVAS_H - 40]]) {
      const cone = ctx.createRadialGradient(lx, ly, 8, lx, ly, 420);
      cone.addColorStop(0, 'rgba(255, 250, 220, 0.14)');
      cone.addColorStop(1, 'rgba(255, 250, 220, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.arc(lx, ly, 420, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Stand tiers top & bottom (cleanly clear of LED ad boards)
    ctx.fillStyle = '#0d1726';
    ctx.fillRect(PITCH.x - 36, 10, PITCH.w + 72, PITCH.y - 34);
    ctx.fillRect(PITCH.x - 36, PITCH.y + PITCH.h + 24, PITCH.w + 72, CANVAS_H - (PITCH.y + PITCH.h + 52));

    // Animated crowd spectators reacting to crowdEnergy & goals
    const energy = state.crowdEnergy;
    const bounceAmp = 1.4 + energy * 8.5;
    const bounceSpeed = 3.2 + energy * 10.5;
    for (const s of state.spectators) {
      const bounce = Math.abs(Math.sin(t * bounceSpeed + s.phase)) * bounceAmp;
      const sy = s.y - bounce;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(s.x - 4, sy + 3.5, 8, 5);

      if (s.hasFlag && energy > 0.3) {
        const wave = Math.sin(t * 11 + s.phase) * 5;
        ctx.strokeStyle = s.team === 'home' ? '#fbbf24' : '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(s.x + 2, sy);
        ctx.lineTo(s.x + 5 + wave, sy - 12 - bounce * 0.4);
        ctx.stroke();
      }
    }

    // Camera flashes in the stands on high excitement
    if (energy > 0.5) {
      const flashCount = Math.floor(energy * 12);
      for (let i = 0; i < flashCount; i++) {
        const fx = PITCH.x + ((Math.sin(t * 17.3 + i * 71.1) * 0.5 + 0.5) * PITCH.w);
        const fy = (i % 2 === 0 ? 34 : PITCH.y + PITCH.h + 44) + Math.cos(t * 9 + i) * 7;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.beginPath();
        ctx.arc(fx, fy, 2.6 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Perimeter LED ad boards cleanly bordered along top and bottom touchlines
    const boards = [
      { text: 'PITCHPULSE STADIUM', col: '#f59e0b' },
      { text: 'SOLARIS FC', col: '#fbbf24' },
      { text: 'PASS • PRESS • STRIKE', col: '#22c55e' },
      { text: 'COBALT UNITED', col: '#38bdf8' },
      { text: 'CLUB CHAMPIONSHIP', col: '#e2e8f0' },
    ];
    const segW = PITCH.w / boards.length;
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < boards.length; i++) {
      const bx = PITCH.x + i * segW;
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(bx + 2, PITCH.y - 21, segW - 4, 14);
      ctx.fillRect(bx + 2, PITCH.y + PITCH.h + 7, segW - 4, 14);
      ctx.fillStyle = boards[i].col;
      ctx.fillText(boards[i].text, bx + segW / 2, PITCH.y - 14);
      ctx.fillText(boards[i].text, bx + segW / 2, PITCH.y + PITCH.h + 14);
    }
  }

  function drawPitchMarkings() {
    // Mowed alternating turf stripes inside tight outer border
    ctx.fillStyle = '#14532d';
    ctx.fillRect(PITCH.x - 10, PITCH.y - 4, PITCH.w + 20, PITCH.h + 8);

    const stripes = 10;
    const sw = PITCH.w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#166534' : '#15803d';
      ctx.fillRect(PITCH.x + i * sw, PITCH.y, sw + 0.5, PITCH.h);
    }

    const cx = PITCH.x + PITCH.w / 2;
    const cy = PITCH.y + PITCH.h / 2;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.lineWidth = 2.4;

    // Outer boundary & halfway line
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    ctx.beginPath();
    ctx.moveTo(cx, PITCH.y);
    ctx.lineTo(cx, PITCH.y + PITCH.h);
    ctx.stroke();

    // Center circle & spot
    ctx.beginPath();
    ctx.arc(cx, cy, PITCH.centerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Left & Right penalty areas + 6-yard boxes + spots + penalty arcs
    for (const side of [-1, 1]) {
      const gx = side < 0 ? PITCH.x : PITCH.x + PITCH.w;
      const sign = side < 0 ? 1 : -1;

      // 18-yard box
      ctx.strokeRect(
        side < 0 ? gx : gx - PITCH.boxW,
        cy - PITCH.boxH / 2,
        PITCH.boxW,
        PITCH.boxH,
      );
      // 6-yard box
      ctx.strokeRect(
        side < 0 ? gx : gx - PITCH.sixW,
        cy - PITCH.sixH / 2,
        PITCH.sixW,
        PITCH.sixH,
      );
      // Penalty spot
      const spotX = gx + sign * PITCH.penaltyDist;
      ctx.beginPath();
      ctx.arc(spotX, cy, 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Penalty arc outside box
      const arcSpan = 0.68;
      ctx.beginPath();
      if (side < 0) ctx.arc(spotX, cy, PITCH.centerR, -arcSpan, arcSpan);
      else ctx.arc(spotX, cy, PITCH.centerR, Math.PI - arcSpan, Math.PI + arcSpan);
      ctx.stroke();
    }

    // Corner arcs & waving corner flags
    const cr = 18;
    const corners = [
      [PITCH.x, PITCH.y, 0, Math.PI / 2, 1],
      [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2, Math.PI, -1],
      [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI, Math.PI * 1.5, -1],
      [PITCH.x, PITCH.y + PITCH.h, Math.PI * 1.5, Math.PI * 2, 1],
    ];
    for (const [ax, ay, a0, a1, flagDir] of corners) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ax, ay, cr, a0, a1);
      ctx.stroke();

      // Pole & pennant
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax, ay - 14);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(ax, ay - 14);
      ctx.lineTo(ax + flagDir * 10, ay - 11);
      ctx.lineTo(ax, ay - 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawGoal(side, ripple, hitY, t) {
    const cy = PITCH.y + PITCH.h / 2;
    const top = cy - PITCH.goalHalfH;
    const bot = cy + PITCH.goalHalfH;
    const lineX = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 'left' ? -1 : 1;
    const backX = lineX + dir * PITCH.goalDepth;
    const roofLift = 11;

    // Net interior subtle shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.moveTo(lineX, top);
    ctx.lineTo(backX, top + 6);
    ctx.lineTo(backX, bot - 6);
    ctx.lineTo(lineX, bot);
    ctx.closePath();
    ctx.fill();

    // Dynamic rippling net mesh lines
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.42)';
    ctx.lineWidth = 1;
    const rows = 9;
    const cols = 4;
    for (let r = 0; r <= rows; r++) {
      const ry = top + (r / rows) * (bot - top);
      const distFactor = Math.exp(-Math.pow((ry - hitY) / 48, 2));
      const bulge = ripple * Math.sin(t * 26 + r * 0.9) * 10 * distFactor + ripple * 12 * distFactor;
      const bx = backX + dir * bulge;
      ctx.beginPath();
      ctx.moveTo(lineX, ry - roofLift * 0.4);
      ctx.lineTo(bx, ry);
      ctx.stroke();
    }
    for (let c = 1; c <= cols; c++) {
      const f = c / cols;
      ctx.beginPath();
      for (let r = 0; r <= rows; r++) {
        const ry = top + (r / rows) * (bot - top);
        const distFactor = Math.exp(-Math.pow((ry - hitY) / 48, 2));
        const bulge = ripple * f * (10 * Math.sin(t * 26 + r) + 12) * distFactor;
        const px = lineX + dir * PITCH.goalDepth * f + dir * bulge;
        const py = ry - roofLift * (1 - f) * 0.4;
        if (r === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // 3D frame: crossbar + posts
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lineX, top);
    ctx.lineTo(backX, top + 6);
    ctx.lineTo(backX, bot - 6);
    ctx.lineTo(lineX, bot);
    ctx.stroke();

    // Raised bright white front crossbar & goalposts
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(lineX, top);
    ctx.lineTo(lineX - dir * 5, top - roofLift);
    ctx.lineTo(lineX - dir * 5, bot - roofLift);
    ctx.lineTo(lineX, bot);
    ctx.stroke();

    for (const py of [top, bot]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lineX, py, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayersAndGuides(state, input) {
    const owner = getOwner(state);
    const controlled = state.players.find((p) => p.id === state.controlledId) || null;
    const mouse = input.getMouse();

    // Compute aim vector for controlled player
    let aimX = controlled?.dirX ?? 1;
    let aimY = controlled?.dirY ?? 0;
    if (controlled && mouse.active) {
      const dx = mouse.x - controlled.x;
      const dy = mouse.y - controlled.y;
      const d = Math.hypot(dx, dy);
      if (d > 8) {
        aimX = dx / d;
        aimY = dy / d;
      }
    }

    // Pass target indicator ring under receiver
    if (owner && owner.id === state.controlledId) {
      const target = findPassTarget(state, owner, aimX, aimY);
      if (target) {
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(target.x, target.y + 4, 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Sort players by y for clean depth overlap
    const ordered = [...state.players].sort((a, b) => a.y - b.y);
    for (const p of ordered) {
      const teamCfg = TEAMS[p.team];
      const isCtrl = p.id === state.controlledId;
      const bodyColor = p.isGK ? teamCfg.gkPrimary : teamCfg.primary;
      const footSwing = Math.sin(p.stride) * 4.5;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 10, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Active controlled indicator ring + stamina arc
      if (isCtrl) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.92)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y + 6, 19, 0, Math.PI * 2);
        ctx.stroke();

        // Stamina radial arc
        const stamFrac = p.stamina / 100;
        ctx.strokeStyle = stamFrac > 0.45 ? '#22c55e' : stamFrac > 0.2 ? '#f59e0b' : '#ef4444';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y + 6, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * stamFrac);
        ctx.stroke();

        // Aim arrow
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x + aimX * 22, p.y + aimY * 22);
        ctx.lineTo(p.x + aimX * 40, p.y + aimY * 40);
        ctx.stroke();
      }

      // Slide tackle streak
      if (p.tackleTimer > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.dirX * 22, p.y - p.dirY * 22);
        ctx.stroke();
      }

      // Animated boots
      const perpX = -p.dirY;
      const perpY = p.dirX;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(p.x + perpX * 5 + p.dirX * footSwing, p.y + 6 + perpY * 5 + p.dirY * footSwing, 3.6, 0, Math.PI * 2);
      ctx.arc(p.x - perpX * 5 - p.dirX * footSwing, p.y + 6 - perpY * 5 - p.dirY * footSwing, 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Jersey torso
      ctx.fillStyle = teamCfg.secondary;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 2, 13.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 3, 12.2, 0, Math.PI * 2);
      ctx.fill();

      // Shoulder trim stripe
      ctx.strokeStyle = teamCfg.trim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 3, 11.4, -Math.PI * 0.82, -Math.PI * 0.18);
      ctx.stroke();

      // Goalkeeper gloves
      if (p.isGK) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x + perpX * 12, p.y - 2 + perpY * 12, 3.4, 0, Math.PI * 2);
        ctx.arc(p.x - perpX * 12, p.y - 2 - perpY * 12, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bold readable jersey number
      ctx.fillStyle = p.team === 'home' ? '#0f172a' : '#082f49';
      if (p.isGK) ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.number), p.x, p.y - 2.5);
    }

    // Shot charge meter next to shooter
    if (controlled && state.isChargingShot) {
      const frac = Math.min(1, state.chargeTime / 0.65);
      const bx = controlled.x - 22;
      const by = controlled.y - 28;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fillRect(bx, by, 44, 7);
      ctx.fillStyle = frac > 0.78 ? '#ef4444' : frac > 0.45 ? '#f59e0b' : '#22c55e';
      ctx.fillRect(bx + 1, by + 1, 42 * frac, 5);
    }
  }

  function drawBall(state) {
    const b = state.ball;

    // Speed & altitude tracer ribbon
    for (let i = 0; i < b.trail.length; i++) {
      const tr = b.trail[i];
      const frac = (i + 1) / b.trail.length;
      ctx.fillStyle = b.z > 10
        ? `rgba(251, 191, 36, ${Math.max(0, tr.alpha * 0.45)})`
        : `rgba(255, 255, 255, ${Math.max(0, tr.alpha * 0.36)})`;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y - tr.z * 0.86, 3 + frac * 5.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground drop shadow (separates visibly as z increases)
    const shadowScale = Math.max(0.45, 1 - b.z * 0.004);
    const shadowAlpha = Math.max(0.22, 0.48 - b.z * 0.0022);
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 4, 10 * shadowScale, 5.4 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ball body offset upwards by z height
    const drawY = b.y - b.z * 0.86;
    const radius = 8.8 * (1 + Math.min(0.48, b.z * 0.0048));

    ctx.save();
    ctx.translate(b.x, drawY);

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Spinning pentagon patches so roll & curve read clearly
    ctx.rotate(b.rollAngle);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.34, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * radius * 0.68, Math.sin(ang) * radius * 0.68, radius * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      ctx.fillStyle = c.color;
      ctx.globalAlpha = Math.min(1, c.life);
      ctx.fillRect(c.x, c.y, c.size, c.size * 0.65);
    }
    ctx.globalAlpha = 1;
  }

  function drawMinimap(state) {
    const mw = 148;
    const mh = 74;
    const mx = (CANVAS_W - mw) / 2;
    const my = PITCH.y + PITCH.h - mh - 8;

    ctx.save();
    ctx.fillStyle = 'rgba(9, 17, 26, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeRect(mx, my, mw, mh);

    // Center line
    ctx.beginPath();
    ctx.moveTo(mx + mw / 2, my);
    ctx.lineTo(mx + mw / 2, my + mh);
    ctx.stroke();

    for (const p of state.players) {
      const px = mx + ((p.x - PITCH.x) / PITCH.w) * mw;
      const py = my + ((p.y - PITCH.y) / PITCH.h) * mh;
      ctx.fillStyle = p.team === 'home' ? '#f59e0b' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(px, py, p.id === state.controlledId ? 3.5 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    const bx = mx + ((state.ball.x - PITCH.x) / PITCH.w) * mw;
    const by = my + ((state.ball.y - PITCH.y) / PITCH.h) * mh;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bx, by, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Active player pill bottom-left above controls strip
    const ctrl = state.players.find((p) => p.id === state.controlledId);
    if (ctrl) {
      ctx.fillStyle = 'rgba(9, 17, 26, 0.86)';
      ctx.fillRect(16, CANVAS_H - 36, 178, 24);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.strokeRect(16, CANVAS_H - 36, 178, 24);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${ctrl.number} ${ctrl.name.toUpperCase()}`, 24, CANVAS_H - 24);
      const frac = ctrl.stamina / 100;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(122, CANVAS_H - 28, 62, 8);
      ctx.fillStyle = frac > 0.45 ? '#22c55e' : frac > 0.2 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(122, CANVAS_H - 28, 62 * frac, 8);
    }

    // Live match shots pill bottom-right
    ctx.fillStyle = 'rgba(9, 17, 26, 0.86)';
    ctx.fillRect(CANVAS_W - 190, CANVAS_H - 36, 174, 24);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.strokeRect(CANVAS_W - 190, CANVAS_H - 36, 174, 24);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`SHOTS ${state.stats.home.shots} (${state.stats.home.onTarget}) - (${state.stats.away.onTarget}) ${state.stats.away.shots}`, CANVAS_W - 103, CANVAS_H - 24);
    ctx.restore();
  }

  function draw(state, input, timeSec) {
    ctx.save();
    if (state.cameraShake > 0) {
      const mag = state.cameraShake * 7;
      ctx.translate((Math.sin(timeSec * 61) * mag), (Math.cos(timeSec * 53) * mag));
    }

    drawStadiumAndStands(state, timeSec);
    drawPitchMarkings();
    drawGoal('left', state.nets.leftRipple, state.nets.leftHitY, timeSec);
    drawGoal('right', state.nets.rightRipple, state.nets.rightHitY, timeSec);
    drawPlayersAndGuides(state, input);
    drawBall(state);
    drawConfetti(state);

    if (state.screen === 'playing' || state.screen === 'goal') {
      drawMinimap(state);
    }
    ctx.restore();
  }

  return { draw };
}
