/**
 * A WebSocket that keeps coming back. The server sends a beat every few seconds,
 * so silence means the connection is dead even if the browser hasn't noticed.
 */
export function connect({ onOpen, onMessage, onLost }) {
  let socket = null;
  let lastHeard = 0;
  let attempts = 0;
  let stopped = false;

  const silence = () => performance.now() - lastHeard;

  function open() {
    const opened = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    socket = opened;
    lastHeard = performance.now();
    opened.onopen = onOpen;
    opened.onmessage = (event) => {
      if (opened !== socket) return;
      lastHeard = performance.now();
      attempts = 0;
      onMessage(JSON.parse(event.data));
    };
    opened.onclose = () => {
      if (opened === socket) retry();
    };
  }

  function retry() {
    const old = socket;
    socket = null;
    old?.close();
    if (stopped) return;
    attempts++;
    onLost(attempts);
    setTimeout(open, Math.min(3000, 300 * attempts));
  }

  setInterval(() => {
    if (socket && silence() > 10000) retry();
  }, 1000);
  // a phone waking up often has a dead connection it doesn't know about
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && socket && silence() > 5000) retry();
  });

  return {
    start: open,
    stop() {
      stopped = true;
    },
    send(message) {
      if (socket?.readyState === 1) socket.send(JSON.stringify(message));
    },
  };
}
