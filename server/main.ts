import { dirname, join, resolve } from 'node:path';
import { createGame } from './game.ts';
import { drawMenu, drawRunning, isQuit, pressKey, type Menu } from './menu.ts';
import { listen } from './minecraft/listener.ts';
import { EVERYWHERE, findPortProblem, THIS_COMPUTER } from './ports.ts';
import { createSaves } from './saves.ts';
import { readSettings, writeSettings, type Settings } from './settings.ts';
import { starterStory } from './starter.ts';
import { createStories } from './stories.ts';
import { isTerminal, openBrowser, openTerminal, type Terminal } from './terminal.ts';
import { IS_DEVELOPMENT, startWeb } from './web.ts';

const { DATABASE = 'data/heirloom.db', MINECRAFT_PORT, WEB_PORT, SESSION_SERVER = 'https://sessionserver.mojang.com' } = process.env;

const FOLDER = dirname(resolve(DATABASE));
const SETTINGS = join(FOLDER, 'settings.json');

const load = () => {
  const stories = createStories(DATABASE, 'My first story', starterStory);
  return {
    stories,
    saves: createSaves(DATABASE),
    settings: readSettings(SETTINGS, { minecraftPort: MINECRAFT_PORT, editorPort: WEB_PORT }),
  };
};
type Loaded = ReturnType<typeof load>;

const start = async ({ stories, saves }: Loaded, { minecraftPort, portPerRow, behindProxy, editorPort }: Settings) => {
  const { id, story } = stories.live();
  const game = createGame(story, saves.forStory(id));
  listen(game, { hostname: EVERYWHERE, port: minecraftPort, portPerRow, behindProxy, sessionServer: SESSION_SERVER });
  await startWeb(game, stories, saves, editorPort);
  return `http://${THIS_COMPUTER}:${editorPort}`;
};

const chooseSettings = async ({ draw, nextKey }: Terminal, { stories, settings }: Loaded) => {
  const story = stories.list().find(({ live }) => live)!.name;
  let menu: Menu = { settings, selected: 'start' };
  for (;;) {
    draw(drawMenu(menu, story));
    menu = pressKey(menu, await nextKey());
    if (menu.action === 'quit') return;
    if (menu.action !== 'start') continue;
    const problem = await findPortProblem(menu.settings);
    if (!problem) return menu.settings;
    menu = { settings: menu.settings, selected: problem.setting, message: problem.text };
  }
};

const runInTerminal = async (terminal: Terminal) => {
  const loaded = load();
  const settings = await chooseSettings(terminal, loaded);
  if (!settings) return;
  writeSettings(SETTINGS, settings);
  const url = await start(loaded, settings);
  terminal.draw(drawRunning(settings, url, FOLDER));
  if (settings.openEditor) openBrowser(url);
  for (;;) {
    const key = await terminal.nextKey();
    if (isQuit(key) || key.name === 'q') return;
    if (key.name === 'e') openBrowser(url);
  }
};

const runInBackground = async () => {
  const loaded = load();
  const problem = await findPortProblem(loaded.settings);
  if (problem) throw new Error(problem.text);
  const url = await start(loaded, loaded.settings);
  console.log(`Minecraft on port ${loaded.settings.minecraftPort}, editor on ${url}`);
};

const failure = (error: unknown) => `Heirloom could not start: ${error instanceof Error ? error.message : error}`;

if (isTerminal() && !IS_DEVELOPMENT) {
  const terminal = openTerminal();
  try {
    await runInTerminal(terminal);
  } catch (error) {
    terminal.draw(['', `  ${failure(error)}`, '', `  Its files are in ${FOLDER}`, '', '  Press any key to close.']);
    await terminal.nextKey();
    process.exit(1);
  }
  process.exit();
} else {
  await runInBackground().catch((error) => {
    console.error(failure(error));
    process.exit(1);
  });
}
