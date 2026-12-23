import { afterAll, expect, test } from 'bun:test';
import { findProblems } from '../server/checks.ts';
import { demoStory } from './demo.ts';
import { startFight } from '../server/fight.ts';
import { createGame } from '../server/game.ts';
import { createSaves } from '../server/saves.ts';
import { createStories } from '../server/stories.ts';
import type { Hero, Story, StoryData } from '../server/story.ts';
import { startWeb } from '../server/web.ts';

const { images, ...demo } = demoStory;
const alice = { uuid: 'alice', name: 'Alice' };

const demoWith = (change: (story: StoryData) => void) => {
  const story = structuredClone(demo);
  change(story);
  return story;
};

const problemsWith = (change: (story: StoryData) => void) =>
  findProblems(demoWith(change), new Set(Object.keys(images))).map(({ error, text }) => `${error ? 'error' : 'warning'}: ${text}`);

test('the demo has no problems', () => {
  expect(problemsWith(() => {})).toEqual([]);
});

test('problems that would break the game are errors', () => {
  expect(problemsWith((story) => (story.scenes.outside!.choices[0].otherwise.goTo = 'nowhere'))).toEqual([
    'error: Leads to a scene that does not exist',
  ]);
  expect(problemsWith((story) => (story.scenes.outside!.choices[0].otherwise.fight = 'nobody'))).toEqual([
    'error: Starts a fight with an enemy that does not exist',
  ]);
  expect(problemsWith((story) => (story.scenes.outside!.icon = 'nothing'))).toEqual(['error: The picture "nothing" is missing']);
  const long = 'Knock on the door and wait there until somebody comes to open';
  expect(problemsWith((story) => (story.scenes.outside!.choices[0].otherwise.title = long))).toEqual([
    `error: Too long for a row: ${long}`,
  ]);
});

test('a scene that nothing leads to is only a warning', () => {
  expect(problemsWith((story) => (story.scenes.pond = { ...structuredClone(story.scenes.outside!), name: 'Mill Pond' }))).toEqual([
    'warning: Nothing leads to Mill Pond',
  ]);
});

test('a draft stays away from players until it is published', () => {
  const stories = createStories(':memory:', 'The Old Mill demo', demoStory);
  const { id } = stories.list()[0]!;
  const changed = demoWith((story) => (story.scenes.outside!.name = 'The New Mill'));

  expect(stories.save(id, 1, 'Renamed', changed)).toEqual({ revision: 2 });
  expect(stories.list()).toEqual([{ id, name: 'Renamed', live: true, changed: true }]);
  expect(stories.live()).toEqual({ id, story: demoStory });

  stories.publish(id);
  expect(stories.live().story.scenes.outside!.name).toBe('The New Mill');
  expect(stories.get(id)?.changed).toBe(false);
});

test('an older tab cannot overwrite a newer draft', () => {
  const stories = createStories(':memory:', 'The Old Mill demo', demoStory);
  stories.save(1, 1, 'First tab', demo);
  expect(stories.save(1, 1, 'Second tab', demo)).toBe('stale');
  expect(stories.get(1)?.name).toBe('First tab');
  expect(stories.save(99, 1, 'Nothing', demo)).toBe('missing');
});

test('one story is live, and it cannot be deleted', () => {
  const stories = createStories(':memory:', 'The Old Mill demo', demoStory);
  const second = stories.create('Second', demo);
  expect(stories.remove(1)).toBe(false);
  stories.publish(second);
  expect(
    stories
      .list()
      .filter(({ live }) => live)
      .map(({ id }) => id),
  ).toEqual([second]);
  expect(stories.remove(1)).toBe(true);
});

const play = (prepare: (hero: Hero) => void = () => {}) => {
  const saves = createSaves(':memory:').forStory(1);
  const hero: Hero = { name: 'Alice', age: 16, generation: 1, scene: 'outside', variables: {}, memories: [] };
  prepare(hero);
  saves.savePlayer({ uuid: alice.uuid, turn: 0, hero });
  saves.saveHousehold('ip', alice.uuid);
  return { ...createGame(demoStory, saves, () => 0), saves };
};

const live = (change: (story: StoryData) => void): Story => ({ ...demoWith(change), images });

test('rows from before a story change make no choice', () => {
  const game = play();
  game.view('ip', 1);
  game.changeStory(
    live((story) => (story.scenes.outside!.choices[0].otherwise.title = 'Sing')),
    game.saves,
  );
  expect(JSON.stringify(game.join('ip', 1, alice))).toContain('out of date');
  expect(game.view('ip', 1).title.text).toBe('Sing');
});

test('a hero in a removed scene moves to a starting place', () => {
  const game = play((hero) => (hero.scene = 'bridge'));
  expect(game.view('ip', 0).title.text).toBe('The Toll Bridge');
  game.changeStory(
    live((story) => delete story.scenes.bridge),
    game.saves,
  );
  expect(game.view('ip', 0).title.text).toBe('The Old Mill');
});

test('a changed enemy ends the fight or lowers its health', () => {
  const [wolf] = Object.keys(demo.enemies) as [string];
  const game = play((hero) => void startFight(demoStory, hero, wolf, () => 0));
  const fullBars = game.view('ip', 0).title;
  game.changeStory(
    live((story) => (story.enemies[wolf]!.health = 3)),
    game.saves,
  );
  expect(game.view('ip', 0).title).toEqual(fullBars);
  game.changeStory(
    live((story) => delete story.enemies[wolf]),
    game.saves,
  );
  expect(game.view('ip', 0).title.text).toBe('The Old Mill');
});

const webStories = createStories(':memory:', 'The Old Mill demo', demoStory);
const webSaves = createSaves(':memory:');
const web = await startWeb(createGame(demoStory, webSaves.forStory(1)), webStories, webSaves, 0);
afterAll(() => web.stop(true));
const url = `http://127.0.0.1:${web.port}`;

const send = (method: string, path: string, body: unknown) =>
  fetch(url + path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('other websites cannot reach the editor', async () => {
  expect((await fetch(url)).status).toBe(200);
  expect((await fetch(`${url}/api/stories`, { headers: { origin: 'https://example.com' } })).status).toBe(403);
  expect((await fetch(`${url}/api/stories`, { headers: { host: 'example.com' } })).status).toBe(403);
});

test('every address of the editor refuses other websites', async () => {
  const stories = ['/api/stories', '/api/stories/import', '/api/stories/1', '/api/stories/1/export', '/api/stories/1/live'];
  const strangers: Record<string, string>[] = [{ origin: 'https://example.com' }, { host: 'example.com' }];
  const before = webStories.list();
  for (const path of ['/', '/nothing', '/api/health', '/api/images', ...stories])
    for (const method of ['GET', 'POST', 'PUT', 'DELETE'])
      for (const headers of strangers) expect((await fetch(url + path, { method, headers })).status).toBe(403);
  expect(webStories.list()).toEqual(before);
});

test('the server refuses broken data and stories with errors', async () => {
  expect((await send('PUT', '/api/stories/1', { name: 'Broken', revision: 1, story: { scenes: {} } })).status).toBe(422);
  const broken = demoWith((story) => (story.scenes.outside!.choices[0].otherwise.goTo = 'nowhere'));
  expect(await (await send('PUT', '/api/stories/1', { name: 'Draft', revision: 1, story: broken })).json()).toEqual({ revision: 2 });
  expect((await send('POST', '/api/stories/1/live', { revision: 1 })).status).toBe(409);
  const refused = await send('POST', '/api/stories/1/live', { revision: 2 });
  expect(refused.status).toBe(422);
  expect(await refused.text()).toBe('Leads to a scene that does not exist');
  expect(webStories.live().story).toEqual(demoStory);
});

test('a picture must be a PNG of 64 by 64 pixels', async () => {
  const [icon] = Object.values(images) as [string];
  expect((await send('POST', '/api/images', { copy: icon })).status).toBe(200);
  expect((await send('POST', '/api/images', { copy: icon })).status).toBe(409);
  expect((await send('POST', '/api/images', { 'Bad name': icon })).status).toBe(422);
  expect((await send('POST', '/api/images', { text: 'data:image/png;base64,aGVsbG8=' })).status).toBe(422);
});

test('each story keeps its own heroes, and deleting a story deletes them', async () => {
  const game = createGame(demoStory, webSaves.forStory(1), () => 0);
  game.join('ip', 0, alice);
  game.view('ip', 3);
  game.join('ip', 3, alice);
  const before = game.view('ip', 0);
  expect(before.count.online).toBe(18);

  const { id } = await (await send('POST', '/api/stories', { name: 'Second', story: demo })).json();
  const second = live((story) => (story.scenes.outside!.name = 'Another place'));
  game.changeStory(second, webSaves.forStory(id));
  expect(game.playerCount()).toBe(0);
  expect(JSON.stringify(game.join('ip', 3, alice))).toContain('first of your line');
  expect(game.view('ip', 0)).toMatchObject({ title: { text: 'Another place' }, count: { online: 16 } });

  game.changeStory(demoStory, webSaves.forStory(1));
  expect(game.view('ip', 0)).toEqual(before);

  expect((await fetch(`${url}/api/stories/${id}`, { method: 'DELETE' })).status).toBe(200);
  expect(webSaves.forStory(id).players()).toEqual([]);
  expect(webSaves.forStory(1).players()).toHaveLength(1);
});
