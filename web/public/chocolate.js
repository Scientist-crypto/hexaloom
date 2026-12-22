import { VERTEX_SHADER, FRAGMENT_SHADER } from './chocolate-shader.js';
import { drawPod } from './print.js';

const UNIFORMS = ['uView', 'uOrigin', 'uCell', 'uMelt', 'uTime', 'uSheen', 'uPx', 'uRelief'];

/** Returns a function that draws the bar, or null where WebGL is missing. The game reads fine without it. */
export function makeChocolate(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const relief = drawRelief();
  let uniforms = setUp(gl, relief);
  if (!uniforms) return null;

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    uniforms = null;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    uniforms = setUp(gl, relief);
  });

  /** bar: { width, height, x, y, cell, melt, time, sheen }, or null for an empty canvas. */
  return function draw(bar) {
    if (!uniforms) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!bar) return;
    gl.uniform2f(uniforms.uView, bar.width, bar.height);
    gl.uniform2f(uniforms.uOrigin, bar.x, bar.y);
    gl.uniform1f(uniforms.uCell, bar.cell);
    gl.uniform1f(uniforms.uPx, bar.width / (bar.cell * canvas.width));
    gl.uniform1f(uniforms.uMelt, bar.melt);
    gl.uniform1f(uniforms.uTime, bar.time);
    gl.uniform1f(uniforms.uSheen, bar.sheen);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}

function setUp(gl, relief) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.LUMINANCE,
    relief.width,
    relief.height,
    0,
    gl.LUMINANCE,
    gl.UNSIGNED_BYTE,
    relief.data,
  );

  const uniforms = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
  gl.uniform1i(uniforms.uRelief, 0);
  return uniforms;
}

/** The cacao pod from the wrapper, pressed into every square. */
function drawRelief() {
  const size = 200;
  const canvas = document.createElement('canvas');
  canvas.width = size * 4;
  canvas.height = size * 6;
  const context = canvas.getContext('2d');
  for (let row = 0; row < 6; row++) {
    for (let column = 0; column < 4; column++) {
      const turn = (row + column) % 2 ? Math.PI / 4 : -Math.PI / 4;
      drawPod(context, { x: (column + 0.17) * size, y: (row + 0.17) * size, size: size * 0.66, turn, body: '#fff' });
    }
  }
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const alpha = Float32Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]);
  return { width, height, data: Uint8Array.from(blur(alpha, width)) };
}

/** Two passes each way, so the walls of the pod slope. */
function blur(pixels, width, radius = 3) {
  for (const step of [1, width, 1, width]) {
    pixels = pixels.map((_, i) => {
      let sum = 0;
      for (let offset = -radius; offset <= radius; offset++) sum += pixels[i + offset * step] || 0;
      return sum / (radius * 2 + 1);
    });
  }
  return pixels;
}
