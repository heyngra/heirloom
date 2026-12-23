import { expect, test } from 'bun:test';
import { connect } from 'node:net';
import { createGame } from '../server/game.ts';
import { listen, type ListenerOptions } from '../server/minecraft/listener.ts';
import { packet, packetReader, string, takeFrame, varint } from '../server/minecraft/packets.ts';
import { householdIp, isPrivate, takeProxyHeader } from '../server/minecraft/proxy.ts';
import { createSaves } from '../server/saves.ts';
import { newHero } from '../server/story.ts';
import { demoStory } from './demo.ts';

const v1 = (ip: string, family = 'TCP4') => Buffer.from(`PROXY ${family} ${ip} 10.0.0.1 50000 25565\r\n`);
const v2 = (family: number, addresses: number[], command = 0x21) => {
  const size = Buffer.alloc(2);
  size.writeUInt16BE(addresses.length);
  return Buffer.concat([Buffer.from('0d0a0d0a000d0a515549540a', 'hex'), Buffer.from([command, family]), size, Buffer.from(addresses)]);
};
const V4 = v2(0x11, [203, 0, 113, 9, 10, 0, 0, 1, 1, 2, 3, 4, 0xee, 0, 1, 7]);
const V6 = v2(0x21, [0x20, 1, 0xd, 0xb8, 0, 1, 0, 2, ...Array<number>(28).fill(1)]);
const STATUS = Buffer.concat([
  packet(0, varint(769), string('story.test'), Buffer.alloc(2), varint(1)),
  packet(0),
  packet(1, Buffer.alloc(8)),
]);

test('both header versions give the player IP and leave the rest', () => {
  for (const [header, ip] of [
    [v1('203.0.113.9'), '203.0.113.9'],
    [V4, '203.0.113.9'],
    [V6, '2001:db8:1:2::'],
  ] as const) {
    const taken = takeProxyHeader(Buffer.concat([header, STATUS]))!;
    expect(householdIp(taken.ip!)).toBe(ip);
    expect(taken.rest).toEqual(STATUS);
    for (let length = 0; length < header.length; length++) expect(takeProxyHeader(header.subarray(0, length))).toBeNull();
  }
  expect(takeProxyHeader(v2(0, [], 0x20))).toMatchObject({ ip: undefined });
  expect(takeProxyHeader(Buffer.from('PROXY UNKNOWN\r\n'))).toMatchObject({ ip: undefined });
});

test('broken headers are refused', () => {
  const tooLong = v2(0x11, []);
  tooLong.writeUInt16BE(0xffff, 14);
  for (const broken of [
    STATUS,
    v1('nonsense'),
    Buffer.from('PROXY TCP4\r\n'),
    Buffer.alloc(200, 'PROXY '),
    v2(0x11, [1]),
    v2(0x11, [1, 2, 3, 4], 0x11),
    tooLong,
  ])
    expect(() => takeProxyHeader(broken)).toThrow();
});

test('one IPv6 home is one household, and IPv4 inside IPv6 stays IPv4', () => {
  expect(householdIp('2001:db8:1:2:aaaa::1')).toBe(householdIp('2001:0DB8:1:2::ffff'));
  expect(householdIp('2001:db8::1')).toBe('2001:db8:0:0::');
  expect(householdIp('::ffff:192.0.2.1')).toBe('192.0.2.1');
  expect(householdIp('0000:0000:0000:0000:0000:ffff:c000:0201')).toBe('192.0.2.1');
  expect(['127.0.0.1', '192.168.1.4', '172.31.0.1', '100.100.1.1'].every(isPrivate)).toBe(true);
  expect(['203.0.113.9', '172.32.0.1', '2001:db8:0:0::'].some(isPrivate)).toBe(false);
});

const saves = createSaves(':memory:').forStory(1);
for (const [name, ip] of [
  ['Alice', '203.0.113.9'],
  ['Bob', '203.0.113.10'],
] as const) {
  saves.savePlayer({ uuid: name, turn: 0, hero: newHero('outside', name) });
  saves.saveHousehold(ip, name);
}

const start = (options: Partial<ListenerOptions>) =>
  listen(createGame(demoStory, saves), { hostname: '127.0.0.1', port: 0, sessionServer: 'http://127.0.0.1:1', ...options });

const ask = (port: number, ...chunks: Buffer[]) =>
  new Promise<string>((resolve) => {
    let received: Buffer = Buffer.alloc(0);
    const socket = connect(port, '127.0.0.1', async () => {
      for (const chunk of chunks) {
        socket.write(chunk);
        await Bun.sleep(10);
      }
    });
    socket.on('data', (chunk: Buffer) => (received = Buffer.concat([received, chunk])));
    socket.on('error', () => {});
    socket.on('close', () => {
      if (received.length === 0) return resolve('');
      const reader = packetReader(takeFrame(received, 1 << 20)!.frame);
      reader.varint();
      resolve(reader.string());
    });
  });

test('players behind one tunnel see their own heroes', async () => {
  const server = start({ behindProxy: true });
  const [alice, bob] = await Promise.all([ask(server.port, Buffer.concat([V4, STATUS])), ask(server.port, v1('203.0.113.10'), STATUS)]);
  expect(alice).toContain('Alice');
  expect(bob).toContain('Bob');
  const header = v1('203.0.113.10');
  expect(await ask(server.port, header.subarray(0, 9), header.subarray(9), STATUS)).toContain('Bob');
  expect(await ask(server.port, STATUS)).toBe('');
  server.stop();
});

test('without the setting, nobody can claim another IP', async () => {
  const server = start({});
  expect(await ask(server.port, v1('203.0.113.9'), STATUS, STATUS, STATUS)).toBe('');
  expect(await ask(server.port, STATUS)).not.toContain('Alice');
  server.stop();
});

test('limits count the players, not the tunnel', async () => {
  const server = start({ behindProxy: true, limits: { total: 100, perIp: 10, newPerIp: 2 } });
  const visit = (ip: string) => ask(server.port, v1(ip), STATUS);
  expect([await visit('203.0.113.9'), await visit('203.0.113.9'), await visit('203.0.113.9')].map(Boolean)).toEqual([true, true, false]);
  expect(await visit('203.0.113.10')).toContain('Bob');
  server.stop();
});
