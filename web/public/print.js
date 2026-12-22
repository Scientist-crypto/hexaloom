// Everything printed on the wrapper: block letters, cacao pods and torn edges.
export const INK = { choc: '#2e0f0a', tomato: '#cf2517', pink: '#ffb3bf', mint: '#8fd6c3' };

/** Sizes a canvas for the screen's pixels and returns its context with its size in CSS px. */
function prepare(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const scale = Math.min(3, devicePixelRatio || 1);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  return { context, width, height };
}

/* Block letters */

/** One letter stretched to fill its box, the way a sign cutter would. */
function drawLetter(context, letter, x, y, width, height) {
  context.font = '100px "Wrapper Block"';
  const size = context.measureText(letter);
  const inkWidth = size.actualBoundingBoxLeft + size.actualBoundingBoxRight;
  const inkHeight = size.actualBoundingBoxAscent + size.actualBoundingBoxDescent;
  context.save();
  context.translate(x, y);
  context.scale(width / inkWidth, height / inkHeight);
  context.fillText(letter, size.actualBoundingBoxLeft, size.actualBoundingBoxAscent);
  context.restore();
}

function letterWeight(letter) {
  if (letter === 'I') return 0.52;
  return 'MW'.includes(letter) ? 1.22 : 1;
}

function drawLetters(context, text, { x = 0, y = 0, width, height, gap }) {
  const letters = [...text];
  const total = letters.reduce((sum, letter) => sum + letterWeight(letter), 0);
  const unit = (width - gap * (letters.length - 1)) / total;
  for (const letter of letters) {
    const letterWidth = letterWeight(letter) * unit;
    drawLetter(context, letter, x, y, letterWidth, height);
    x += letterWidth + gap;
  }
}

/** One word filling a canvas. */
export function drawWord(canvas, text, ink) {
  const { context, width, height } = prepare(canvas);
  context.fillStyle = ink;
  drawLetters(context, text, { width, height, gap: width * 0.022 });
}

// Where MELTED drips, as fractions of the title. `flare` is how far the letter's foot spreads into the drip.
const DRIPS = [
  { x: 0.5985, width: 0.058, length: 0.66, flare: 0 },
  { x: 0.728, width: 0.042, length: 0.26, flare: 0.45 },
  { x: 0.8, width: 0.05, length: 0.95, flare: 0.35 },
  { x: 0.905, width: 0.05, length: 0.5, flare: 0.5 },
];

/** WHO / MELTED / IT?  with the end of MELTED running down beside IT? */
export function drawTitle(canvas, ink) {
  const { context, width, height } = prepare(canvas);
  const gap = Math.min(width, height) * 0.028;
  const first = height * 0.3;
  const second = height * 0.34;
  const third = height - first - second - gap * 2;
  const secondTop = first + gap;
  const thirdTop = secondTop + second + gap;
  context.fillStyle = ink;
  drawLetters(context, 'WHO', { width, height: first, gap });
  drawLetters(context, 'MELTED', { y: secondTop, width, height: second, gap });
  drawLetters(context, 'IT?', { y: thirdTop, width: width * 0.56, height: third, gap });

  for (const drip of DRIPS) {
    const dripWidth = width * drip.width;
    drawDrip(context, {
      left: width * drip.x - dripWidth / 2,
      width: dripWidth,
      top: secondTop + second - 1,
      bottom: thirdTop + (third - dripWidth * 0.62) * drip.length,
      neck: second * 0.16,
      flare: dripWidth * drip.flare,
    });
  }
}

function drawDrip(context, { left, width, top, bottom, neck, flare }) {
  const right = left + width;
  context.beginPath();
  context.moveTo(left - flare, top);
  context.lineTo(right + flare, top);
  context.quadraticCurveTo(right, top, right - width * 0.06, top + neck);
  context.bezierCurveTo(
    right - width * 0.1,
    bottom - width,
    right + width * 0.1,
    bottom - width / 2,
    right + width * 0.1,
    bottom,
  );
  context.arc(left + width / 2, bottom, width * 0.6, 0, Math.PI);
  context.bezierCurveTo(
    left - width * 0.1,
    bottom - width / 2,
    left + width * 0.1,
    bottom - width,
    left + width * 0.06,
    top + neck,
  );
  context.quadraticCurveTo(left, top, left - flare, top);
  context.fill();
}

/* Cacao pods */

/** Without a `rib` colour the ribs are cut out of the pod instead. */
export function drawPod(context, { x, y, size, turn, body, rib }) {
  context.save();
  context.translate(x + size / 2, y + size / 2);
  context.rotate(turn);
  context.scale(size, size);

  context.fillStyle = body;
  context.beginPath();
  context.moveTo(0, -0.46);
  context.bezierCurveTo(0.13, -0.36, 0.3, -0.22, 0.28, 0.06);
  context.bezierCurveTo(0.26, 0.28, 0.12, 0.38, 0.03, 0.46);
  context.lineTo(-0.03, 0.46);
  context.bezierCurveTo(-0.12, 0.38, -0.26, 0.28, -0.28, 0.06);
  context.bezierCurveTo(-0.3, -0.22, -0.13, -0.36, 0, -0.46);
  context.fill();

  if (rib) context.strokeStyle = rib;
  else context.globalCompositeOperation = 'destination-out';
  context.lineWidth = rib ? 0.036 : 0.05;
  context.lineCap = 'round';
  for (const offset of [-0.17, -0.06, 0.06, 0.17]) {
    context.beginPath();
    context.moveTo(offset * 0.35, -0.3);
    context.bezierCurveTo(offset * 1.25, -0.12, offset * 1.25, 0.16, offset * 0.4, 0.33);
    context.stroke();
  }
  context.restore();
}

/** A chequerboard of pods in three inks. */
export function drawPods(canvas, columns, [first, second, third]) {
  const { context, width, height } = prepare(canvas);
  const size = width / columns;
  for (let row = 0; row * size < height; row++) {
    for (let column = 0; column < columns; column++) {
      const odd = (row + column) % 2 === 1;
      const x = column * size;
      const y = row * size;
      context.fillStyle = odd ? second : first;
      context.fillRect(x - 0.5, y - 0.5, size + 1, size + 1); // overlap, so no hairlines show
      drawPod(context, {
        x,
        y,
        size,
        turn: odd ? Math.PI / 4 : -Math.PI / 4,
        body: odd ? first : third,
        rib: odd ? second : first,
      });
    }
  }
}

/* Torn paper */

/** Gives an element a ragged bottom edge with a lip of bare paper, through --tear and --lip. */
export function tearEdge(node) {
  const steps = 64;
  const tear = [];
  const lip = [];
  let edge = 0;
  let thickness = 5;
  for (let i = 0; i <= steps; i++) {
    edge += (Math.random() - 0.5) * 4 - edge * 0.14;
    thickness += (Math.random() - 0.5) * 4 - (thickness - 5) * 0.2;
    const x = ((100 * i) / steps).toFixed(2);
    tear.push(`${x}% calc(100% - ${(14 + edge).toFixed(1)}px)`);
    lip.push(`${x}% calc(100% - ${(14 + edge - Math.max(1.5, thickness)).toFixed(1)}px)`);
  }
  node.style.setProperty('--tear', `polygon(100% 0, 0 0, ${tear.join()})`);
  node.style.setProperty('--lip', `polygon(100% 0, 0 0, ${lip.join()})`);
}
