/** Keeps whatever element has the id "time" counting down to the end of the phase. */
export function makeCountdown() {
  let ends = 0;
  function update() {
    const clock = document.getElementById('time');
    if (clock) clock.textContent = ends ? Math.max(0, Math.ceil((ends - performance.now()) / 1000)) : '';
  }
  setInterval(update, 200);
  return {
    update,
    set(milliseconds) {
      ends = milliseconds ? performance.now() + milliseconds : 0;
    },
  };
}
