const BAUD_RATE = 115200;
const MAX_LINE = 512;

/** Talks to the ESP32 over USB, one JSON object per line. Anything else on the wire is ignored. */
export function makeChip({ onLine, onState }) {
  const serial = navigator.serial;
  let port = null;
  let writer = null;
  let connected = false;
  let greeting = 0;

  function setConnected(value) {
    if (value === connected) return;
    connected = value;
    onState(connected);
  }

  async function write(message) {
    try {
      await writer.write(new TextEncoder().encode(`${JSON.stringify(message)}\n`));
    } catch {
      setConnected(false);
    }
  }

  /** Boards often restart when the port opens, so keep saying hello for a few seconds. */
  function greet() {
    let attempts = 0;
    greeting = setInterval(() => {
      if (connected || ++attempts > 12) clearInterval(greeting);
      else write({ c: 'hello' });
    }, 500);
  }

  function readLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message?.e === 'hello' && message.name === 'hexaloom' && message.v === 2) setConnected(true);
    else if (connected) onLine(message);
  }

  async function readLines() {
    const reader = port.readable.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop().slice(-MAX_LINE);
      lines.forEach(readLine);
    }
  }

  async function open(newPort) {
    if (port) return;
    port = newPort;
    try {
      await port.open({ baudRate: BAUD_RATE });
      writer = port.writable.getWriter();
      greet();
      await readLines();
    } catch (err) {
      console.warn('Serial:', err.message);
    }
    clearInterval(greeting);
    try {
      writer?.releaseLock();
      await port.close();
    } catch {
      // already unplugged
    }
    port = writer = null;
    setConnected(false);
  }

  if (serial) {
    serial.getPorts().then(([known]) => known && open(known));
    serial.addEventListener('connect', (event) => open(event.target)); // plugged back in
  }

  return {
    supported: Boolean(serial),
    open,
    write,
    async choose() {
      try {
        await open(await serial.requestPort());
      } catch {
        // closed the browser's list without picking one
      }
    },
  };
}
