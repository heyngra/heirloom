import { createServer, connect } from 'node:net';
import { rowPorts } from './rows.ts';
import { MOST_PORT, type Settings } from './settings.ts';

export const EVERYWHERE = '0.0.0.0';
export const THIS_COMPUTER = '127.0.0.1';

const ANSWER_TIME = 1000;

const isAnswering = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ port, host: THIS_COMPUTER, timeout: ANSWER_TIME });
    const finish = (answer: boolean) => {
      socket.destroy();
      resolve(answer);
    };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });

const canListen = (port: number, host: string) =>
  new Promise<boolean>((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)));
  });

type PortProblem = { setting: 'minecraftPort' | 'editorPort'; text: string };

export const findPortProblem = async ({ minecraftPort, editorPort, portPerRow }: Settings): Promise<PortProblem | undefined> => {
  const ports = rowPorts(minecraftPort, portPerRow);
  const onMinecraft = (text: string): PortProblem => ({ setting: 'minecraftPort', text });
  if (ports.at(-1)! > MOST_PORT) return onMinecraft(`Five ports are needed, so the first can be ${MOST_PORT - ports.length + 1} at most.`);
  if (ports.includes(editorPort)) return { setting: 'editorPort', text: 'Minecraft and the editor need different ports.' };
  for (const port of ports) {
    if (await isAnswering(port))
      return onMinecraft(`Port ${port} is taken, maybe by a Minecraft server or another Heirloom. Close it or choose another port.`);
    if (!(await canListen(port, EVERYWHERE))) return onMinecraft(`This computer does not allow port ${port}. Choose another port.`);
  }
  if (await isAnswering(editorPort))
    return { setting: 'editorPort', text: `Port ${editorPort} is taken by another program. Close it or choose another port.` };
  if (!(await canListen(editorPort, THIS_COMPUTER)))
    return { setting: 'editorPort', text: `This computer does not allow port ${editorPort}. Choose another port.` };
  return undefined;
};
