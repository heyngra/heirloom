import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demoStory } from './demo.ts';
import { createGame } from '../server/game.ts';
import { createSaves } from '../server/saves.ts';
import { currentScene, newHero, pick, startingPlace, type Random } from '../server/story.ts';
import type { RowIndex } from '../server/rows.ts';

const alice = { uuid: 'alice', name: 'Alice' };

const startGame = (random?: Random) => {
  const game = createGame(demoStory, createSaves(':memory:').forStory(1), random);
  game.join('ip', 0, alice);
  return {
    title: (row: RowIndex) => game.view('ip', row).title.text,
    choose(row: RowIndex) {
      game.view('ip', row);
      return JSON.stringify(game.join('ip', row, alice));
    },
    game,
  };
};

test('knocking three times gives three results and opens the door', () => {
  const { title, choose } = startGame();
  expect(title(1)).toBe('Knock on the door');
  expect(choose(1)).toContain('We are closed');
  expect(title(1)).toBe('Knock again');
  expect(choose(1)).toContain('Still closed');
  expect(title(1)).toBe('Knock a third time');
  expect(choose(1)).toContain('Three knocks');
  expect(title(0)).toBe('Inside the Mill');
});

test('the demo can be finished', () => {
  const { title, choose, game } = startGame(() => 0.99);
  expect(choose(3)).toContain('You are 18 now');
  choose(1);
  expect(choose(1)).toContain("You received: Miller's key");
  choose(4);
  expect(title(3)).toBe('Mend the lock');
  expect(choose(4)).toContain('You are not alone');
  while (game.view('ip', 0).title.text !== 'The Toll Bridge') choose(2);
  expect(choose(2)).toContain("You received: Miller's ring");
  expect(choose(2)).toContain('PAID');
  expect(title(3)).toBe('Cross the bridge');
  choose(3);
  expect(title(0)).toBe('Greywood');
  expect(choose(3)).toContain('end of the demo');
});

test('a hero dies at 100 and the heir continues what the family began', () => {
  const { title, choose, game } = startGame();
  choose(3);
  for (let age = 18; age < 93; age += 5) choose(2);
  choose(2);
  const death = choose(2);
  expect(death).toContain('Your life ends at 103');
  expect(title(0)).toBe('The Old Mill');
  expect(title(1)).toBe('Go inside');
  expect(death).toContain('Passed on: Patched coat (+3 health)');
  const story = game.view('ip', 0);
  expect(story.count.online).toBe(16);
  expect(story.hover.join('\n')).toContain('Your parent lived to be 103.');
  expect(story.hover.join('\n')).toContain('Patched coat');
});

test('every goTo points to a scene, and row text fits', () => {
  for (const scene of Object.values(demoStory.scenes)) {
    expect(scene.summary.length).toBeLessThanOrEqual(44);
    for (const choice of scene.choices) {
      for (const version of [...choice.variants, choice.otherwise]) {
        if (version.fight) expect(demoStory.enemies).toHaveProperty(version.fight);
        if (version.goTo) expect(demoStory.scenes).toHaveProperty(version.goTo);
        expect(version.title.length).toBeLessThanOrEqual(44);
        expect(version.detail.length).toBeLessThanOrEqual(44);
      }
    }
  }
});

test('a choice with no matching variant uses the fallback', () => {
  const hero = newHero('outside', 'Alice');
  const outcome = pick(demoStory, hero, currentScene(demoStory, hero).choices[3]);
  expect(outcome.version.fight).toBe('wolf');
});

test('a restart keeps the hero and the household', () => {
  const folder = mkdtempSync(join(tmpdir(), 'heirloom-'));
  const path = join(folder, 'game.db');

  const saves = createSaves(path);
  const game = createGame(demoStory, saves.forStory(1));
  game.join('ip', 0, alice);
  game.view('ip', 3);
  game.join('ip', 3, alice);
  saves.close();

  const reopened = createSaves(path);
  const restarted = createGame(demoStory, reopened.forStory(1));
  const story = restarted.view('ip', 0);
  expect(story.title.text).toBe('Inside the Mill');
  expect(story.count.online).toBe(18);
  restarted.view('ip', 4);
  expect(JSON.stringify(restarted.join('ip', 4, alice))).toContain('The door swings shut');

  const removedScene = createGame({ ...demoStory, scenes: { outside: demoStory.scenes.outside! } }, reopened.forStory(1));
  expect(removedScene.view('ip', 0).title.text).toBe('The Old Mill');
  reopened.close();
  rmSync(folder, { recursive: true });
});

test('the family history decides where an heir starts', () => {
  const start = (variables: Record<string, number>, roll = 0) => startingPlace(demoStory, { generation: 2, variables }, () => roll).scene;
  expect(start({})).toBe('outside');
  expect(start({ trollKilledParent: 1 })).toBe('camp');
  expect(start({ trollKilledParent: 1, trollBeaten: 1 })).toBe('greywood');
  expect(start({ trollBeaten: 1 }, 0.99)).toBe('outside');
});

test('every starting place is a scene', () => {
  const { variants, otherwise } = demoStory.starts;
  for (const { scene } of [...variants, otherwise].flatMap(({ places }) => places)) {
    expect(demoStory.scenes).toHaveProperty(scene);
  }
});

test('a repeated memory moves to the top instead of appearing twice', () => {
  const hero = { ...newHero('camp', 'Alice'), variables: { campFire: 1 }, memories: ['Something older.'] };
  const fire = currentScene(demoStory, hero).choices[0];
  pick(demoStory, hero, fire);
  pick(demoStory, hero, fire);
  expect(hero.memories).toEqual(['The ferryman says: look at its feet.', 'Something older.']);
});
