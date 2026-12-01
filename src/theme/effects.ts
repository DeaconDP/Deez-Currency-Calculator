/**
 * Moving backdrops for looks that have one. Only DIGITAL RAIN needs script
 * (falling code on a canvas behind the calculator); the other looks are CSS.
 * Off when the user asks for reduced motion, paused while the app is hidden.
 */

const GLYPHS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ0123456789$€£¥₿+-=";
const CELL = 16;
const FPS = 14;

let canvas: HTMLCanvasElement | null = null;
let timer: number | null = null;
let drops: number[] = [];

function resize() {
  if (!canvas) return;
  canvas.width = Math.ceil(innerWidth / 2);
  canvas.height = Math.ceil(innerHeight / 2);
  const columns = Math.ceil(canvas.width / (CELL / 2));
  drops = Array.from({ length: columns }, (_, i) => drops[i] ?? Math.random() * -40);
}

function frame() {
  if (!canvas || document.hidden) return;
  const ctx = canvas.getContext("2d")!;
  const cell = CELL / 2; // drawn at half resolution, scaled up crisp
  ctx.fillStyle = "rgba(0, 10, 2, 0.22)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `${cell}px "Press Start 2P", monospace`;
  ctx.textBaseline = "top";
  drops.forEach((y, i) => {
    const glyph = GLYPHS[Math.floor(Math.random() * GLYPHS.length)]!;
    const x = i * cell;
    ctx.fillStyle = "#00ff41";
    ctx.fillText(glyph, x, (y - 1) * cell);
    ctx.fillStyle = "#d8ffe0"; // bright head
    ctx.fillText(glyph, x, y * cell);
    drops[i] = y * cell > canvas!.height && Math.random() > 0.97 ? 0 : y + 1;
  });
}

function startRain() {
  if (canvas || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  canvas = document.createElement("canvas");
  canvas.className = "look-fx";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  resize();
  addEventListener("resize", resize);
  timer = window.setInterval(frame, 1000 / FPS);
}

function stopRain() {
  if (timer !== null) clearInterval(timer);
  timer = null;
  removeEventListener("resize", resize);
  canvas?.remove();
  canvas = null;
  drops = [];
}

/** Starts or stops the backdrop that belongs to a look. */
export function syncLookEffects(look: string) {
  if (look === "rain") startRain();
  else stopRain();
}
