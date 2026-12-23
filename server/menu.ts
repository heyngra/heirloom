import { ROWS, localAddress, rowPorts, SUBDOMAINS, type RowIndex } from './rows.ts';
import { MINECRAFT_PORT, MOST_PORT, type Settings } from './settings.ts';

export type Key = { name?: string; sequence?: string; ctrl?: boolean };
type Action = 'start' | 'quit';

const ITEMS = ['start', 'minecraftPort', 'portPerRow', 'behindProxy', 'editorPort', 'openEditor', 'quit'] as const;
type Item = (typeof ITEMS)[number];

export type Menu = { settings: Settings; selected: Item; typing?: string; message?: string; action?: Action };

const LABELS: Record<Item, string> = {
  start: 'Start',
  minecraftPort: 'Minecraft port',
  portPerRow: 'A port for each row',
  behindProxy: 'Behind a tunnel',
  editorPort: 'Editor port',
  openEditor: 'Open the editor on start',
  quit: 'Quit',
};
const HINTS: Record<Item, string> = {
  start: 'Press Enter to start, or the arrow keys to change a setting.',
  minecraftPort: `Type a number. Minecraft uses ${MINECRAFT_PORT} when an address has no port.`,
  portPerRow: 'Press Enter to change. Choose yes on a Mac, or when players join without a domain. It uses five ports in a row.',
  behindProxy: 'Press Enter to change. The tunnel must send PROXY protocol, and then only the tunnel can connect.',
  editorPort: 'Type a number. Only this computer can open the editor.',
  openEditor: 'Press Enter to change.',
  quit: 'Press Enter to quit.',
};
const LABEL_WIDTH = Math.max(...Object.values(LABELS).map(({ length }) => length)) + 3;
const PORT_DIGITS = String(MOST_PORT).length;

const yesOrNo = (value: boolean) => (value ? 'yes' : 'no');
const bold = (text: string) => `\x1b[1m${text}\x1b[22m`;
const yellow = (text: string) => `\x1b[33m${text}\x1b[39m`;

type Switch = 'portPerRow' | 'behindProxy' | 'openEditor';
const isSwitch = (item: Item): item is Switch => item === 'portPerRow' || item === 'behindProxy' || item === 'openEditor';
const isPort = (item: Item) => item === 'minecraftPort' || item === 'editorPort';

const finishTyping = ({ typing, message, ...menu }: Menu): Menu => {
  const { selected, settings } = menu;
  if (typing === undefined || !isPort(selected)) return menu;
  const port = Number(typing);
  if (port < 1 || port > MOST_PORT) return { ...menu, message: `A port is a number from 1 to ${MOST_PORT}.` };
  return { ...menu, settings: { ...settings, [selected]: port } };
};

const move = (menu: Menu, step: number): Menu => {
  const finished = finishTyping(menu);
  if (finished.message) return finished;
  return { ...finished, selected: ITEMS[(ITEMS.indexOf(menu.selected) + step + ITEMS.length) % ITEMS.length]! };
};

const toggle = ({ message, ...menu }: Menu, item: Switch): Menu => ({
  ...menu,
  settings: { ...menu.settings, [item]: !menu.settings[item] },
});

export const isQuit = ({ name, ctrl }: Key) => ctrl === true && name === 'c';

export const pressKey = (menu: Menu, key: Key): Menu => {
  const { selected, settings, typing } = menu;
  const { name, sequence = '' } = key;
  if (isQuit(key)) return { ...menu, action: 'quit' };
  if (name === 'up') return move(menu, -1);
  if (name === 'down' || name === 'tab') return move(menu, 1);
  if (isPort(selected)) {
    if (/^\d$/.test(sequence)) return { ...menu, message: undefined, typing: `${typing ?? ''}${sequence}`.slice(0, PORT_DIGITS) };
    if (name === 'backspace') return { ...menu, message: undefined, typing: (typing ?? String(settings[selected])).slice(0, -1) };
    if (name === 'escape') return { ...menu, message: undefined, typing: undefined };
  }
  if (isSwitch(selected) && ['return', 'enter', 'space', 'left', 'right'].includes(name ?? '')) return toggle(menu, selected);
  if (name !== 'return' && name !== 'enter') return menu;
  return selected === 'start' || selected === 'quit' ? { ...menu, action: selected } : move(menu, 1);
};

export const drawMenu = ({ settings, selected, typing, message }: Menu, story: string) => {
  const values: Partial<Record<Item, string>> = {
    minecraftPort: String(settings.minecraftPort),
    editorPort: String(settings.editorPort),
    portPerRow: yesOrNo(settings.portPerRow),
    behindProxy: yesOrNo(settings.behindProxy),
    openEditor: yesOrNo(settings.openEditor),
    ...(typing !== undefined && { [selected]: `${typing}_` }),
  };
  const rows = ITEMS.map((item) => {
    const row = `${LABELS[item].padEnd(LABEL_WIDTH)}${values[item] ?? ''}`.trimEnd();
    return item === selected ? bold(`> ${row}`) : `  ${row}`;
  });
  return ['', bold('  Heirloom'), `  Live story: ${story}`, '', ...rows, '', `  ${message ? yellow(message) : HINTS[selected]}`];
};

export const drawRunning = ({ minecraftPort, portPerRow, behindProxy }: Settings, editorUrl: string, folder: string) => {
  const ports = rowPorts(minecraftPort, portPerRow);
  const addressOf = (row: RowIndex) => {
    const port = ports[row] ?? minecraftPort;
    return `${localAddress(portPerRow ? 0 : row)}${port === MINECRAFT_PORT ? '' : `:${port}`}`;
  };
  const names = SUBDOMAINS.join(', ');
  const tunnel = [
    '  Turn on PROXY protocol in the tunnel, and point it at:',
    ...ports.map((port) => `    ${localAddress(0)}:${port}`),
    '',
    portPerRow
      ? '  Players add the five addresses of the tunnel, in the order of these ports.'
      : `  Players add five addresses, a domain with the names ${names} in front.`,
  ];
  const direct = [
    '  In Minecraft, add these five servers in this order:',
    ...ROWS.map((row) => `    ${addressOf(row)}`),
    '',
    portPerRow
      ? '  On other computers, put the address of this one in place of 127.0.0.1.'
      : `  On other computers, use a domain with the names ${names} in front, or turn on a port for each row.`,
  ];
  return [
    '',
    bold('  Heirloom is running'),
    '',
    ...(behindProxy ? tunnel : direct),
    '',
    '  Write the story in the editor:',
    `    ${editorUrl}`,
    '',
    '  Stories and players are saved in:',
    `    ${folder}`,
    '',
    '  Press E to open the editor, or Q to stop Heirloom.',
    '',
  ];
};
