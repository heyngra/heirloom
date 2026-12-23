import { expect, test } from 'bun:test';
import { connect } from 'node:net';
import { createGame } from '../server/game.ts';
import { createLimits } from '../server/minecraft/limits.ts';
import { listen, type ListenerOptions } from '../server/minecraft/listener.ts';
import { packet, packetReader, string, takeFrame, varint } from '../server/minecraft/packets.ts';
import { createSaves } from '../server/saves.ts';
import { demoStory } from './demo.ts';

const start = (options: Partial<ListenerOptions> = {}) =>
  listen(createGame(demoStory, createSaves(':memory:').forStory(1)), {
    hostname: '127.0.0.1',
    port: 0,
    sessionServer: 'http://127.0.0.1:1',
    ...options,
  });

const askStatus = (host: string) => [packet(0, varint(769), string(host), Buffer.alloc(2), varint(1)), packet(0)];

const visit = (port: number, ...packets: Buffer[]) =>
  new Promise<Buffer>((resolve) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(Buffer.concat(packets)));
    let received: Buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => (received = Buffer.concat([received, chunk])));
    socket.on('error', () => {});
    socket.on('close', () => resolve(received));
  });

test('one address cannot open too many connections', () => {
  const limits = createLimits({ total: 5, perIp: 2, newPerIp: 4 });
  const enter = (ip: string) => limits.enter(ip);
  expect(['1.1.1.1', '1.1.1.1', '1.1.1.1', '2.2.2.2'].map(enter)).toEqual([true, true, false, true]);
  limits.leave('1.1.1.1');
  expect(enter('1.1.1.1')).toBe(true);
  limits.leave('1.1.1.1');
  expect(enter('1.1.1.1')).toBe(false);
  expect(['127.0.0.1', '127.0.0.1', '127.0.0.1', '127.0.0.1'].map(enter)).toEqual([true, true, true, false]);
});

test('a full server refuses, and has room again when somebody leaves', async () => {
  const server = start({ limits: { total: 1, perIp: 1, newPerIp: 1 } });
  const first = connect(server.port, '127.0.0.1');
  await new Promise((resolve) => first.once('connect', resolve));
  await Bun.sleep(50);
  expect(await visit(server.port, ...askStatus('story.test'))).toHaveLength(0);
  first.destroy();
  await Bun.sleep(50);
  const answer = await visit(server.port, ...askStatus('story.test'), packet(1, Buffer.alloc(8)));
  expect(answer.length).toBeGreaterThan(100);
  server.stop();
});

test('a connection gets one status, however often it asks', async () => {
  const server = start();
  const [handshake, request] = askStatus('story.test') as [Buffer, Buffer];
  const once = await visit(server.port, handshake, request, packet(1, Buffer.alloc(8)));
  const often = await visit(server.port, handshake, ...Array.from({ length: 500 }, () => request));
  expect(often.length).toBeLessThanOrEqual(once.length);
  server.stop();
});

test('with a port for each row, an address without a name shows every row', async () => {
  const PORT = 25741;
  const server = start({ port: PORT, portPerRow: true });
  const titles = await Promise.all(
    [0, 1, 2, 3, 4].map(async (row) => {
      const answer = await visit(PORT + row, ...askStatus('203.0.113.5'), packet(1, Buffer.alloc(8)));
      const reader = packetReader(takeFrame(answer, 1 << 20)!.frame);
      reader.varint();
      return JSON.stringify(JSON.parse(reader.string()).favicon);
    }),
  );
  expect(new Set(titles).size).toBe(5);
  server.stop();
});
