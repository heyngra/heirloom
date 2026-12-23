import { randomBytes } from 'node:crypto';
import type { Socket } from 'bun';
import type { Game } from '../game.ts';
import { rowFromHost, rowPorts, ROWS, type RowIndex } from '../rows.ts';
import { text, type Text } from '../text.ts';
import { AES_BYTES, decryptRsa, encryptCfb8, publicKeyDer, sessionHash } from './crypto.ts';
import { createLimits, LIMITS, type Limits } from './limits.ts';
import { byteArray, packet, packetReader, string, takeFrame, type PacketReader } from './packets.ts';
import { householdIp, isPrivate, takeProxyHeader } from './proxy.ts';
import { verifyAccount, type Account } from './session.ts';
import { createVerifiedLogins } from './verified-logins.ts';

const MAX_FRAME_BYTES = 8192;
const IDLE_SECONDS = 15;
const LONGEST_VISIT_MS = 30_000;
const PORT_BYTES = 2;
const PING_BYTES = 8;
const VERIFY_TOKEN_BYTES = 4;
const NEXT_IS_STATUS = 1;
const PROTOCOL_1_20_5 = 766;
const SHOULD_AUTHENTICATE = Buffer.from([1]);

const STATUS = 0;
const PONG = 1;
const KICK = 0;
const ENCRYPTION_REQUEST = 1;

type State =
  | { phase: 'proxy' }
  | { phase: 'handshake' }
  | { phase: 'status'; row: RowIndex; protocol: number }
  | { phase: 'ping' }
  | { phase: 'login'; row: RowIndex; protocol: number }
  | { phase: 'encryption'; row: RowIndex; name: string; verifyToken: Buffer }
  | { phase: 'closing' };
type StateOf<P extends State['phase']> = Extract<State, { phase: P }>;
type Client = Socket<{ state: State; input: Buffer; output: Buffer; ip: string; counted: boolean; deadline?: Timer }>;

export type ListenerOptions = {
  hostname: string;
  port: number;
  portPerRow?: boolean;
  behindProxy?: boolean;
  sessionServer: string;
  limits?: Limits;
};

const kickPacket = (message: Text) => packet(KICK, string(JSON.stringify(message)));
const hoverLineId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const terminate = (socket: Client) => void socket.terminate();

const flush = (socket: Client) => {
  const connection = socket.data;
  const written = socket.write(connection.output);
  if (written > 0) connection.output = connection.output.subarray(written);
  if (connection.state.phase === 'closing' && connection.output.length === 0) socket.end();
};

const send = (socket: Client, data: Buffer) => {
  socket.data.output = Buffer.concat([socket.data.output, data]);
  flush(socket);
};

const finish = (socket: Client, data: Buffer) => {
  socket.data.state = { phase: 'closing' };
  send(socket, data);
};

const onHandshake = (socket: Client, reader: PacketReader, portRow: RowIndex) => {
  const protocol = reader.varint();
  const row = rowFromHost(reader.string()) || portRow;
  reader.bytes(PORT_BYTES);
  socket.data.state = { phase: reader.varint() === NEXT_IS_STATUS ? 'status' : 'login', row, protocol };
};

export const listen = (
  game: Game,
  { hostname, port, portPerRow = false, behindProxy = false, sessionServer, limits = LIMITS }: ListenerOptions,
) => {
  const verifiedLogins = createVerifiedLogins();
  const visits = createLimits(limits);

  const sendStatus = (socket: Client, { row, protocol }: StateOf<'status'>) => {
    const { title, detail, icon, count, hover } = game.view(socket.data.ip, row);
    const status = {
      version: { name: 'Heirloom', protocol },
      players: { ...count, sample: hover.map((name, i) => ({ name, id: hoverLineId(i) })) },
      description: text(title, '\n', detail),
      favicon: icon || undefined,
    };
    socket.data.state = { phase: 'ping' };
    send(socket, packet(STATUS, string(JSON.stringify(status))));
  };

  const onLoginStart = (socket: Client, { row, protocol }: StateOf<'login'>, reader: PacketReader) => {
    const name = reader.string();
    const { ip } = socket.data;
    const account = verifiedLogins.find(ip, name);
    if (account) return finish(socket, kickPacket(game.join(ip, row, account)));

    const verifyToken = randomBytes(VERIFY_TOKEN_BYTES);
    socket.data.state = { phase: 'encryption', row, name, verifyToken };
    const fields = [string(''), byteArray(publicKeyDer), byteArray(verifyToken)];
    if (protocol >= PROTOCOL_1_20_5) fields.push(SHOULD_AUTHENTICATE);
    send(socket, packet(ENCRYPTION_REQUEST, ...fields));
  };

  const kick = (socket: Client, secret: Buffer, message: Text) => finish(socket, encryptCfb8(secret, secret, kickPacket(message)));

  const completeLogin = async (socket: Client, { name, row }: StateOf<'encryption'>, secret: Buffer) => {
    const { ip } = socket.data;
    let account: Account | null;
    try {
      account = await verifyAccount(sessionServer, name, sessionHash(secret));
    } catch (error) {
      console.error('Could not reach the session server:', error);
      return kick(socket, secret, text('Mojang is not answering right now. Try again in a minute.'));
    }
    if (!account) return kick(socket, secret, text('Minecraft could not verify your account. Restart the game and try again.'));
    verifiedLogins.remember(ip, account);
    kick(socket, secret, game.join(ip, row, account));
  };

  const onEncryptionResponse = (socket: Client, state: StateOf<'encryption'>, reader: PacketReader) => {
    const secret = decryptRsa(reader.byteArray());
    const token = decryptRsa(reader.byteArray());
    if (secret.length !== AES_BYTES || !token.equals(state.verifyToken)) throw new Error('Invalid encryption response');
    socket.data.state = { phase: 'closing' };
    void completeLogin(socket, state, secret);
  };

  const sendPong = (socket: Client, reader: PacketReader) => finish(socket, packet(PONG, reader.bytes(PING_BYTES)));

  const handlePacket = (socket: Client, reader: PacketReader, portRow: RowIndex) => {
    const id = reader.varint();
    const { state } = socket.data;
    switch (state.phase) {
      case 'proxy':
        return;
      case 'handshake':
        return onHandshake(socket, reader, portRow);
      case 'status':
        return id === STATUS ? sendStatus(socket, state) : sendPong(socket, reader);
      case 'ping':
        return id === PONG ? sendPong(socket, reader) : terminate(socket);
      case 'login':
        return onLoginStart(socket, state, reader);
      case 'encryption':
        return onEncryptionResponse(socket, state, reader);
      case 'closing':
        return;
      default: {
        const _exhaustive: never = state;
        return _exhaustive;
      }
    }
  };

  const enter = (socket: Client, ip: string) => {
    socket.data.ip = ip;
    socket.data.counted = visits.enter(ip);
    if (!socket.data.counted) terminate(socket);
    return socket.data.counted;
  };

  const readProxyHeader = (socket: Client) => {
    const connection = socket.data;
    const header = takeProxyHeader(connection.input);
    if (!header || !enter(socket, header.ip === undefined ? connection.ip : householdIp(header.ip))) return false;
    connection.input = header.rest;
    connection.state = { phase: 'handshake' };
    return true;
  };

  const receive = (socket: Client, chunk: Buffer, portRow: RowIndex) => {
    const connection = socket.data;
    const isClosing = () => connection.state.phase === 'closing';
    if (isClosing()) return;
    connection.input = Buffer.concat([connection.input, chunk]);
    if (connection.state.phase === 'proxy' && !readProxyHeader(socket)) return;
    while (!isClosing()) {
      const next = takeFrame(connection.input, MAX_FRAME_BYTES);
      if (!next) return;
      connection.input = next.rest;
      handlePacket(socket, packetReader(next.frame), portRow);
    }
  };

  const openPort = (rowPort: number, portRow: RowIndex) =>
    Bun.listen<Client['data']>({
      hostname,
      port: rowPort,
      socket: {
        open: (socket) => {
          const ip = householdIp(socket.remoteAddress);
          socket.data = {
            state: { phase: behindProxy ? 'proxy' : 'handshake' },
            input: Buffer.alloc(0),
            output: Buffer.alloc(0),
            ip,
            counted: false,
          };
          if (behindProxy ? !isPrivate(ip) : !enter(socket, ip)) return terminate(socket);
          socket.data.deadline = setTimeout(terminate, LONGEST_VISIT_MS, socket);
          socket.timeout(IDLE_SECONDS);
        },
        close: ({ data: { ip, counted, deadline } }) => {
          clearTimeout(deadline);
          if (counted) visits.leave(ip);
        },
        data: (socket, chunk) => {
          try {
            receive(socket, chunk, portRow);
          } catch {
            terminate(socket);
          }
        },
        drain: flush,
        timeout: terminate,
        error: terminate,
      },
    });

  const servers = rowPorts(port, portPerRow).map((rowPort, row) => openPort(rowPort, ROWS[row]!));
  return { port: servers[0]!.port, stop: () => servers.forEach((server) => server.stop(true)) };
};
