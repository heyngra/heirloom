import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drawMenu, pressKey, type Menu } from '../server/menu.ts';
import { findPortProblem } from '../server/ports.ts';
import { createSaves } from '../server/saves.ts';
import { readSettings, writeSettings, type Settings } from '../server/settings.ts';
import { starterStory } from '../server/starter.ts';
import { createStories } from '../server/stories.ts';

const settings: Settings = { minecraftPort: 25565, portPerRow: false, behindProxy: false, editorPort: 3000, openEditor: true };
const defaults: Settings = { ...settings, portPerRow: process.platform === 'darwin' };

const press = (menu: Menu, ...names: string[]) =>
  names.reduce((current, name) => pressKey(current, /^\d$/.test(name) ? { sequence: name } : { name }), menu);

const inFolder = async (use: (folder: string) => unknown) => {
  const folder = mkdtempSync(join(tmpdir(), 'heirloom-'));
  try {
    await use(folder);
  } finally {
    rmSync(folder, { recursive: true });
  }
};

const holdPort = (host: string) =>
  new Promise<{ port: number; free: () => void }>((resolve) => {
    const server = createServer();
    server.listen(0, host, () => resolve({ port: (server.address() as { port: number }).port, free: () => server.close() }));
  });

test('the menu changes settings and starts', () => {
  const start: Menu = { settings, selected: 'start' };
  expect(press(start, 'return').action).toBe('start');
  expect(press(start, 'up', 'return').action).toBe('quit');

  const changed = press(
    start,
    'down',
    '2',
    '5',
    '6',
    '0',
    'down',
    'space',
    'down',
    'space',
    'down',
    'backspace',
    '5',
    'down',
    'space',
    'down',
    'down',
  );
  expect(changed).toEqual({
    settings: { minecraftPort: 2560, portPerRow: true, behindProxy: true, editorPort: 3005, openEditor: false },
    selected: 'start',
  });
  expect(press(start, 'down', '7', 'escape', 'down').settings).toEqual(settings);
});

test('an impossible port is refused', () => {
  const menu = press({ settings, selected: 'minecraftPort' }, '9', '9', '9', '9', '9', 'return');
  expect(menu).toMatchObject({ selected: 'minecraftPort', settings });
  expect(drawMenu(menu, 'Story').join('\n')).toContain('from 1 to 65535');
  expect(press({ settings, selected: 'editorPort', typing: '' }, 'down').message).toBeDefined();
});

test('a taken port is noticed however the other program listens', async () => {
  for (const host of ['0.0.0.0', '127.0.0.1', '::']) {
    const { port, free } = await holdPort(host);
    expect(await findPortProblem({ ...settings, minecraftPort: port, editorPort: 1 })).toMatchObject({ setting: 'minecraftPort' });
    free();
  }
  expect(await findPortProblem({ ...settings, editorPort: 25565 })).toMatchObject({ setting: 'editorPort' });
});

test('settings are kept, and broken ones become the defaults', () =>
  inFolder((folder) => {
    const path = join(folder, 'settings.json');
    expect(readSettings(path)).toEqual(defaults);
    writeSettings(path, { ...defaults, editorPort: 4000 });
    expect(readSettings(path)).toEqual({ ...defaults, editorPort: 4000 });
    expect(readSettings(path, { minecraftPort: '25570' })).toEqual({ ...defaults, minecraftPort: 25570, editorPort: 4000 });
    for (const broken of ['{', 'null', '{"editorPort":-1}']) {
      writeFileSync(path, broken);
      expect(readSettings(path)).toEqual(defaults);
    }
  }));

test('the first story can go live as it is', () => {
  const stories = createStories(':memory:', 'My first story', starterStory);
  expect(stories.list()).toMatchObject([{ name: 'My first story', live: true }]);
  expect(stories.errors(stories.live().story)).toEqual([]);
});

test('heroes from before stories had their own are kept', () =>
  inFolder((folder) => {
    const path = join(folder, 'heirloom.db');
    createStories(path, 'My first story', starterStory).close();
    const old = new Database(path);
    old.run('CREATE TABLE players (uuid TEXT PRIMARY KEY, turn INTEGER NOT NULL, hero TEXT NOT NULL) STRICT');
    old.run('CREATE TABLE households (ip TEXT PRIMARY KEY, uuid TEXT NOT NULL REFERENCES players) STRICT');
    const hero = { name: 'Alice', generation: 2, age: 40, scene: 'outside', variables: {}, memories: [] };
    old.query('INSERT INTO players VALUES (?, ?, ?)').run('alice', 7, JSON.stringify(hero));
    old.query('INSERT INTO households VALUES (?, ?)').run('ip', 'alice');
    old.close();

    for (const _ of [1, 2]) {
      const saves = createSaves(path);
      expect(saves.forStory(1).players()).toEqual([{ uuid: 'alice', turn: 7, hero }]);
      saves.forStory(1).saveHousehold('ip2', 'bob');
      saves.close();
    }
  }));
