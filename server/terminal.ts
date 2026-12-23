import { on } from 'node:events';
import { emitKeypressEvents } from 'node:readline';
import type { Key } from './menu.ts';

const HOME = '\x1b[H';
const CLEAR_LINE = '\x1b[K';
const CLEAR_BELOW = '\x1b[J';
const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';

export const isTerminal = () => process.stdin.isTTY === true && process.stdout.isTTY === true;

export const openTerminal = () => {
  const { stdin, stdout } = process;
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  const keys = on(stdin, 'keypress');
  stdin.resume();
  process.on('exit', () => {
    stdin.setRawMode(false);
    stdout.write(SHOW_CURSOR);
  });

  return {
    draw: (lines: string[]) =>
      void stdout.write(`${HIDE_CURSOR}${HOME}${lines.map((line) => `${line}${CLEAR_LINE}\r\n`).join('')}${CLEAR_BELOW}`),
    nextKey: async (): Promise<Key> => {
      const { value } = await keys.next();
      const [sequence, key] = value ?? [];
      return { sequence, ...key };
    },
  };
};

export type Terminal = ReturnType<typeof openTerminal>;

const OPENERS: Partial<Record<NodeJS.Platform, string[]>> = {
  win32: ['rundll32', 'url.dll,FileProtocolHandler'],
  darwin: ['open'],
};

export const openBrowser = (url: string) => {
  try {
    Bun.spawn([...(OPENERS[process.platform] ?? ['xdg-open']), url], { stdio: ['ignore', 'ignore', 'ignore'] }).unref();
  } catch {}
};
