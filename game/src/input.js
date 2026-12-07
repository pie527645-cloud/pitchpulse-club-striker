import { CANVAS_H, CANVAS_W } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const pending = new Set();
  let mouse = { x: CANVAS_W * 0.65, y: CANVAS_H * 0.5, active: false };
  let leftDown = false;

  function toCanvasCoords(ev) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: mouse.x, y: mouse.y };
    const scale = Math.min(rect.width / CANVAS_W, rect.height / CANVAS_H);
    const drawW = CANVAS_W * scale;
    const drawH = CANVAS_H * scale;
    const offX = (rect.width - drawW) / 2;
    const offY = (rect.height - drawH) / 2;
    return {
      x: ((ev.clientX - rect.left - offX) / drawW) * CANVAS_W,
      y: ((ev.clientY - rect.top - offY) / drawH) * CANVAS_H,
    };
  }

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    if (!keys.has(code)) {
      pending.add(`down:${code}`);
    }
    keys.add(code);
  });

  window.addEventListener('keyup', (e) => {
    const code = e.code;
    keys.delete(code);
    pending.add(`up:${code}`);
  });

  canvas.addEventListener('mousemove', (e) => {
    const pt = toCanvasCoords(e);
    mouse.x = pt.x;
    mouse.y = pt.y;
    mouse.active = true;
  });

  canvas.addEventListener('mousedown', (e) => {
    const pt = toCanvasCoords(e);
    mouse.x = pt.x;
    mouse.y = pt.y;
    mouse.active = true;
    if (e.button === 0) {
      leftDown = true;
      pending.add('down:MouseLeft');
    } else if (e.button === 2) {
      pending.add('down:MouseRight');
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0 && leftDown) {
      leftDown = false;
      pending.add('up:MouseLeft');
    }
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    moveVec() {
      let x = 0;
      let y = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
      return { x, y };
    },
    isSprint() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
    isShootHeld() {
      return keys.has('KeyK') || leftDown;
    },
    getMouse() {
      return mouse;
    },
    consumeActions() {
      const out = Array.from(pending);
      pending.clear();
      return out;
    },
  };
}
