// Extra buttons on the host page in dev mode. The fake chip is a stand-in serial port,
// so everything above it is the code a real ESP32 would use.
function fakePort() {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let incoming;
  let buffer = '';
  let melters = [];

  const reply = (message, delay) =>
    setTimeout(() => {
      try {
        incoming.enqueue(encoder.encode(`${JSON.stringify(message)}\r\n`));
      } catch {
        // unplugged while thinking
      }
    }, delay);

  function answer({ c, id, tables, accused }) {
    if (c === 'hello') reply({ e: 'hello', name: 'hexaloom', v: 2 }, 60);
    if (c === 'pick') {
      melters = tables.map((size) => Math.floor(Math.random() * size));
      reply({ e: 'pick', id, seats: melters }, 90);
    }
    if (c === 'verdict') reply({ e: 'verdict', id, guilty: accused.map((seat, i) => seat === melters[i]) }, 4000);
  }

  return {
    async open() {
      this.readable = new ReadableStream({
        start(controller) {
          incoming = controller;
          controller.enqueue(encoder.encode('rst:0x1 (POWERON_RESET)\n{boot noise\n'));
        },
      });
      this.writable = new WritableStream({
        write(bytes) {
          buffer += decoder.decode(bytes);
          const lines = buffer.split('\n');
          buffer = lines.pop();
          for (const line of lines) answer(JSON.parse(line));
        },
      });
    },
    async close() {},
    button() {
      reply({ e: 'button' }, 0);
    },
    unplug() {
      incoming.close();
    },
  };
}

export default function addButtons({ box, send, chip }) {
  let port = null;
  const button = (label, onclick) =>
    box.append(Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick }));

  button('+1 bot', () => send({ t: 'bots', count: 1 }));
  button('+5 bots', () => send({ t: 'bots', count: 5 }));
  button('Fake chip', () => {
    if (port) {
      port.unplug();
      port = null;
    } else {
      port = fakePort();
      chip.open(port);
    }
  });
  button('Press BOOT', () => port?.button());
}
