import { afterAll, expect, test } from 'bun:test';
import { constants, createCipheriv, createHash, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { demoStory } from './demo.ts';
import { createGame } from '../server/game.ts';
import { encryptCfb8 } from '../server/minecraft/crypto.ts';
import { listen } from '../server/minecraft/listener.ts';
import { byteArray, packet, packetReader, string, takeFrame, varint } from '../server/minecraft/packets.ts';
import { rowFromHost } from '../server/rows.ts';
import { createSaves } from '../server/saves.ts';

const PROTOCOL_1_21_4 = 769;
const expectedHashes = new Map<string, string>();
let mojangChecks = 0;

const mojang = Bun.serve({
  port: 0,
  fetch(request) {
    mojangChecks++;
    const query = new URL(request.url).searchParams;
    const name = query.get('username')!;
    if (expectedHashes.get(name) !== query.get('serverId')) return new Response(null, { status: 204 });
    return Response.json({ id: createHash('md5').update(name).digest('hex'), name });
  },
});

const server = listen(createGame(demoStory, createSaves(':memory:').forStory(1)), {
  hostname: '127.0.0.1',
  port: 0,
  sessionServer: `http://127.0.0.1:${mojang.port}`,
});

afterAll(() => {
  server.stop();
  mojang.stop(true);
});

const handshake = (host: string, next: number) => packet(0, varint(PROTOCOL_1_21_4), string(host), Buffer.from([0x63, 0xdd]), varint(next));

const open = async (...packets: Buffer[]) => {
  const socket = connect(server.port, '127.0.0.1');
  const chunks = socket[Symbol.asyncIterator]();
  let input: Buffer = Buffer.alloc(0);
  for (const data of packets) socket.write(data);

  const readFrame = async () => {
    for (;;) {
      const next = takeFrame(input, 1 << 20);
      if (next) {
        input = next.rest;
        return packetReader(next.frame);
      }
      const chunk = await chunks.next();
      if (chunk.done) throw new Error('Server closed the connection');
      input = Buffer.concat([input, chunk.value]);
    }
  };

  const readToEnd = async () => {
    for (;;) {
      const chunk = await chunks.next();
      if (chunk.done) return input;
      input = Buffer.concat([input, chunk.value]);
    }
  };

  return { socket, readFrame, readToEnd };
};

const hoverText = (status: { players: { sample: { name: string }[] } }) => status.players.sample.map((line) => line.name).join('\n');

const ping = async (host: string) => {
  const { socket, readFrame, readToEnd } = await open(handshake(host, 1), packet(0));
  const reader = await readFrame();
  expect(reader.varint()).toBe(0);
  const status = JSON.parse(reader.string());
  const clock = randomBytes(8);
  socket.write(packet(1, clock));
  expect(await readToEnd()).toEqual(packet(1, clock));
  return status;
};

const decryptCfb8 = (key: Buffer, data: Buffer): Buffer => {
  const aes = createCipheriv('aes-128-ecb', key, null).setAutoPadding(false);
  const stream = Buffer.concat([key, data]);
  return Buffer.from(data.map((byte, i) => byte ^ aes.update(stream.subarray(i, i + 16))[0]!));
};

const join = async (host: string, name: string, { verified = true } = {}) => {
  const { socket, readFrame, readToEnd } = await open(handshake(host, 2), packet(0, string(name), Buffer.alloc(16)));
  const reader = await readFrame();
  const id = reader.varint();
  if (id === 0) return reader.string();
  expect(id).toBe(1);
  reader.string();
  const publicKey = reader.byteArray();
  const token = reader.byteArray();

  const secret = randomBytes(16);
  const digest = createHash('sha1').update(secret).update(publicKey).digest('hex');
  if (verified) expectedHashes.set(name, BigInt.asIntN(160, BigInt(`0x${digest}`)).toString(16));

  const key = createPublicKey({ key: publicKey, format: 'der', type: 'spki' });
  const encrypt = (data: Buffer) => byteArray(publicEncrypt({ key, padding: constants.RSA_PKCS1_PADDING }, data));
  socket.write(packet(1, encrypt(secret), encrypt(token)));

  const kick = packetReader(takeFrame(decryptCfb8(secret, await readToEnd()), 1 << 20)!.frame);
  expect(kick.varint()).toBe(0);
  return kick.string();
};

test('CFB8 matches the NIST SP 800-38A test vector', () => {
  const key = Buffer.from('2b7e151628aed2a6abf7158809cf4f3c', 'hex');
  const iv = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex');
  const plain = Buffer.from('6bc1bee22e409f96e93d7e117393172aae2d', 'hex');
  expect(encryptCfb8(key, iv, plain).toString('hex')).toBe('3b79424c9c0dd436bace9e0ed4586a4f32b9');
});

test('the address decides the row', () => {
  expect(['story.x.pl', 'a.x.pl', 'D.x.pl', '127.0.0.3', 'x.pl'].map(rowFromHost)).toEqual([0, 1, 4, 2, 0]);
  expect(rowFromHost('b.x.pl\0FML3\0')).toBe(2);
});

test('a player is born, chooses, and cannot use an outdated row', async () => {
  expect(JSON.stringify(await ping('story.test'))).toContain('Heirloom');
  expect(await join('a.test', 'Mallory', { verified: false })).toContain('could not verify');

  expect(await join('c.test', 'Alice')).toContain('first of your line');
  expect(await join('c.test', 'Alice')).toContain('out of date');

  const row = await ping('c.test');
  expect(row.players).toMatchObject({ online: 2, max: 84 });
  expect(hoverText(row)).toContain('Costs 2 of your 84 remaining years');
  expect(row.favicon).toStartWith('data:image/png;base64,');
  expect(await join('c.test', 'Alice')).toContain('The lock gives');
  expect(await join('c.test', 'Alice')).toContain('out of date');
  expect((await ping('story.test')).players.online).toBe(18);

  expect(await join('a.test', 'Bob')).toContain('first of your line');
  expect((await ping('story.test')).players.online).toBe(16);
  expect(await join('c.test', 'Alice')).toContain('Nothing was chosen');
  const story = await ping('story.test');
  expect(story.players.online).toBe(18);
  expect(hoverText(story)).toContain('You broke into the mill.');

  await ping('d.test');
  expect(await join('d.test', 'Alice')).toContain('The door swings shut');
  await ping('d.test');
  expect(await join('d.test', 'Alice')).toContain('You are not alone on the path.');
  expect(await ping('d.test')).toMatchObject({ description: { extra: [{ text: 'Run for it' }, {}, {}] }, players: { online: 2 } });
  await ping('d.test');
  expect(await join('d.test', 'Alice')).toContain('You are 20 now');

  expect(mojangChecks).toBe(3);
});

test('garbage closes the connection', async () => {
  const socket = connect(server.port, '127.0.0.1');
  socket.on('error', () => {});
  socket.write(Buffer.alloc(64, 0xff));
  await new Promise((resolve) => socket.once('close', resolve));
  expect(socket.bytesRead).toBe(0);
});
