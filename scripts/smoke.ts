import { mkdtempSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { packet, packetReader, string, takeFrame, varint } from '../server/minecraft/packets.ts';
import { ROWS, SUBDOMAINS } from '../server/rows.ts';

const PROTOCOL = 769;
const MINECRAFT_PORT = 25841;
const WEB_PORT = 3841;
const START_TRIES = 50;
const TRY_DELAY = 200;
const MOST_STATUS_BYTES = 1 << 20;
const EDITOR = `http://127.0.0.1:${WEB_PORT}`;

const program = process.argv[2];
if (!program) throw new Error('Give the path of the program to test');

const askTitle = (host: string) =>
  new Promise<string>((done, fail) => {
    let received: Buffer = Buffer.alloc(0);
    const socket = connect(MINECRAFT_PORT, '127.0.0.1', () => {
      const handshake = packet(0, varint(PROTOCOL), string(host), Buffer.alloc(2), varint(1));
      socket.write(Buffer.concat([handshake, packet(0), packet(1, Buffer.alloc(8))]));
    });
    socket.on('data', (chunk: Buffer) => (received = Buffer.concat([received, chunk])));
    socket.on('error', fail);
    socket.on('close', () => {
      const status = takeFrame(received, MOST_STATUS_BYTES);
      if (!status) return fail(new Error(`No status for ${host}`));
      const reader = packetReader(status.frame);
      reader.varint();
      done(JSON.parse(reader.string()).description.extra[0].text);
    });
  });

const waitForEditor = async () => {
  for (let i = 0; i < START_TRIES; i++) {
    const page = await fetch(EDITOR).catch(() => undefined);
    if (page?.ok) return;
    await Bun.sleep(TRY_DELAY);
  }
  throw new Error('The editor did not start');
};

const folder = mkdtempSync(join(tmpdir(), 'heirloom-smoke-'));
const server = Bun.spawn([resolve(program)], {
  cwd: folder,
  env: { ...process.env, MINECRAFT_PORT: String(MINECRAFT_PORT), WEB_PORT: String(WEB_PORT) },
  stdio: ['ignore', 'inherit', 'inherit'],
});

try {
  await waitForEditor();
  const titles = await Promise.all(ROWS.map((row) => askTitle(`${SUBDOMAINS[row]}.test`)));
  if (new Set(titles).size !== ROWS.length) throw new Error(`Rows are mixed up: ${titles.join(', ')}`);
  console.log(titles.join('\n'));
} finally {
  server.kill();
  await server.exited;
  rmSync(folder, { recursive: true });
}
