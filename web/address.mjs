import os from 'node:os';
import qrcode from 'qrcode-generator';

/** The address other devices on the Wi-Fi can most likely reach. */
export function lanAddress() {
  const addresses = Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => list.map((entry) => ({ name, ...entry })))
    .filter((entry) => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.'));
  // real network cards before virtual ones, home-style addresses before the rest
  const rank = ({ name, address }) =>
    (/^(en|eth|wl|wi-?fi)/i.test(name) ? 0 : 2) + (/^(192\.168|10|172)\./.test(address) ? 0 : 1);
  return addresses.sort((a, b) => rank(a) - rank(b))[0]?.address ?? 'localhost';
}

/** The code as rows of '1' and '0'. */
export function qrRows(text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const cells = [...Array(code.getModuleCount()).keys()];
  return cells.map((y) => cells.map((x) => (code.isDark(y, x) ? 1 : 0)).join(''));
}
