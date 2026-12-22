import { makeChocolate } from './chocolate.js';

const SWEEP_SECONDS = 1.4;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** Animates the chocolate: where it hangs, how melted it is, when it trembles. */
export function makeBar(canvas) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let draw = null;
  let position = null; // () => ({ x, y, cell }) in px
  let melt = 0;
  let goal = 0;
  let speed = 1;
  let trembling = 0; // seconds since it started, 0 when still
  let sweep = 1; // progress of the light across a solid bar
  let flow = 0;
  let frame = 0;
  let lastFrame = 0;
  let quality = 1;
  let slowFrames = 0;

  function resize() {
    const scale = Math.min(2, devicePixelRatio || 1) * quality;
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
  }

  /** Draws at a lower resolution on phones that can't keep up. */
  function watchSpeed(gap) {
    if (gap <= 26 || gap >= 200) {
      slowFrames = Math.max(0, slowFrames - 0.5);
    } else if (++slowFrames > 24 && quality > 0.55) {
      quality -= 0.15;
      slowFrames = 0;
      resize();
    }
  }

  function wake() {
    if (!draw || frame) return;
    lastFrame = 0;
    frame = requestAnimationFrame(animate);
  }

  function animate(now) {
    frame = 0;
    const gap = lastFrame ? now - lastFrame : 16;
    lastFrame = now;
    watchSpeed(gap);
    if (!position) return draw(null);

    const seconds = Math.min(0.6, gap / 1000);
    const step = seconds * speed;
    melt = Math.abs(goal - melt) <= step ? goal : melt + Math.sign(goal - melt) * step;
    if (sweep < 1) sweep = Math.min(1, sweep + seconds / SWEEP_SECONDS);

    let shownMelt = melt;
    if (trembling) {
      // sags and recovers, faster and faster, like the light on the chip
      trembling += seconds;
      shownMelt += (0.1 + 0.05 * trembling) * (1 - Math.cos(trembling * (2.2 + trembling * 1.5)));
    }
    const flowing = shownMelt > 0.2 && !reducedMotion.matches;
    if (flowing) flow += seconds;

    const eased = shownMelt * shownMelt * (3 - 2 * shownMelt);
    draw({
      ...position(),
      width: innerWidth,
      height: innerHeight,
      melt: Math.min(1, shownMelt * 0.4 + eased * 0.6),
      time: flow,
      sheen: (easeInOut(sweep) - 1) * 0.62,
    });
    if (flowing || trembling || sweep < 1 || melt !== goal) frame = requestAnimationFrame(animate);
  }

  addEventListener('resize', () => {
    if (!draw) return;
    resize();
    wake();
  });

  return {
    /** Takes a function giving { x, y, cell } in px, or null to put the bar away. */
    hang(newPosition) {
      position = newPosition;
      if (position && !draw && !canvas.hidden) {
        resize();
        draw = makeChocolate(canvas);
        canvas.hidden = !draw;
      }
      wake();
    },
    set(amount) {
      melt = goal = amount;
      trembling = 0;
      wake();
    },
    meltTo(amount, seconds) {
      trembling = 0;
      goal = amount;
      speed = Math.abs(goal - melt) / (reducedMotion.matches ? 0.01 : seconds) || 1;
      wake();
    },
    tremble() {
      if (!reducedMotion.matches) trembling ||= 0.001;
      wake();
    },
    shine() {
      if (!reducedMotion.matches) sweep = 0;
      wake();
    },
  };
}
