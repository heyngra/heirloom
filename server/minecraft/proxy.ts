import { BlockList, isIP, isIPv4 } from 'node:net';

const V1_START = Buffer.from('PROXY ');
const V1_LINE = /^PROXY (?:UNKNOWN.*|TCP[46] (\S+) \S+ \d+ \d+)$/;
const V1_MOST_BYTES = 107;
const LINE_END = '\r\n';

const V2_START = Buffer.from('0d0a0d0a000d0a515549540a', 'hex');
const V2_HEADER_BYTES = 16;
const V2_MOST_BYTES = 2048;
const V2_VERSION = 2;
const V2_LOCAL = 0;
const V2_PROXY = 1;
const V2_TCP4 = 0x11;
const V2_TCP6 = 0x21;
const IPV4_BYTES = 4;
const IPV6_BYTES = 16;

const IPV6_GROUPS = 8;
const NETWORK_GROUPS = 4;
const MAPPED_START = '0:0:0:0:0:ffff:';

type Header = { ip?: string; rest: Buffer };

const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ['127.0.0.0', 8],
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['100.64.0.0', 10],
] as const)
  PRIVATE.addSubnet(network, prefix);

export const isPrivate = (ip: string) => isIPv4(ip) && PRIVATE.check(ip);

const ipv6Groups = (ip: string) => {
  const [start = [], end = []] = ip.split('::').map((half) => half.split(':').filter(Boolean));
  const zeros = Array<string>(Math.max(0, IPV6_GROUPS - start.length - end.length)).fill('0');
  return [...start, ...zeros, ...end].map((group) => Number.parseInt(group, 16).toString(16));
};

export const householdIp = (address: string) => {
  const ip = address.replace(/^::ffff:(?=\d+\.)/i, '');
  if (isIPv4(ip)) return ip;
  const groups = ipv6Groups(ip);
  if (!groups.join(':').startsWith(MAPPED_START)) return `${groups.slice(0, NETWORK_GROUPS).join(':')}::`;
  return groups
    .slice(-2)
    .flatMap((group) => [...Buffer.from(group.padStart(4, '0'), 'hex')])
    .join('.');
};

const startsLike = (input: Buffer, start: Buffer) => {
  const length = Math.min(input.length, start.length);
  return input.subarray(0, length).equals(start.subarray(0, length));
};

const takeV1 = (input: Buffer): Header | null => {
  const end = input.subarray(0, V1_MOST_BYTES).indexOf(LINE_END);
  if (end < 0) {
    if (input.length >= V1_MOST_BYTES) throw new RangeError('PROXY line is too long');
    return null;
  }
  const line = V1_LINE.exec(input.toString('latin1', 0, end));
  if (!line || (line[1] !== undefined && !isIP(line[1]))) throw new Error('Invalid PROXY line');
  return { ip: line[1], rest: input.subarray(end + LINE_END.length) };
};

const sourceIp = (family: number, addresses: Buffer) => {
  if (family === V2_TCP4 && addresses.length >= IPV4_BYTES) return addresses.subarray(0, IPV4_BYTES).join('.');
  if (family === V2_TCP6 && addresses.length >= IPV6_BYTES) return addresses.toString('hex', 0, IPV6_BYTES).match(/.{4}/g)!.join(':');
  throw new Error('Unknown PROXY address');
};

const takeV2 = (input: Buffer): Header | null => {
  if (input.length < V2_HEADER_BYTES) return null;
  const length = input.readUInt16BE(14);
  if (length > V2_MOST_BYTES) throw new RangeError('PROXY header is too long');
  const end = V2_HEADER_BYTES + length;
  if (input.length < end) return null;
  const [version, command] = [input[12]! >> 4, input[12]! & 0xf];
  if (version !== V2_VERSION || (command !== V2_LOCAL && command !== V2_PROXY)) throw new Error('Unknown PROXY version');
  return { ip: command === V2_PROXY ? sourceIp(input[13]!, input.subarray(V2_HEADER_BYTES, end)) : undefined, rest: input.subarray(end) };
};

export const takeProxyHeader = (input: Buffer): Header | null => {
  if (startsLike(input, V1_START)) return takeV1(input);
  if (startsLike(input, V2_START)) return takeV2(input);
  throw new Error('The PROXY header is missing');
};
