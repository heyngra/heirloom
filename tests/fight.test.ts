import { expect, test } from 'bun:test';
import { demoStory } from './demo.ts';
import { chance, currentAnswer, playRound, startFight } from '../server/fight.ts';
import { createGame } from '../server/game.ts';
import { heirloomBonus, raiseHeir } from '../server/heirs.ts';
import { CHOICE_ROWS, type RowIndex } from '../server/rows.ts';
import { createSaves } from '../server/saves.ts';
import { allTells, newHero, type Answers, type Fight, type Hero, type Random, type Story, type Variables } from '../server/story.ts';

const alice = { uuid: 'alice', name: 'Alice' };

const die =
  (side: number): Random =>
  () =>
    (side - 1) / 20;

const fightWith = (enemy: string, changes: Partial<Fight> = {}, variables: Variables = {}) => {
  const hero = newHero('outside', 'Alice');
  Object.assign(hero.variables, variables);
  const fight = startFight(demoStory, hero, enemy, die(1));
  Object.assign(fight, changes);
  return { hero, fight };
};

const gameWith = (hero: Hero, { story = demoStory, random }: { story?: Story; random?: Random } = {}) => {
  const saves = createSaves(':memory:').forStory(1);
  saves.savePlayer({ uuid: alice.uuid, turn: 0, hero });
  saves.saveHousehold('ip', alice.uuid);
  const game = createGame(story, saves, random);
  return {
    game,
    saves,
    choose(row: RowIndex) {
      game.view('ip', row);
      return JSON.stringify(game.join('ip', row, alice));
    },
  };
};

test('the roll decides the result and must reach the needed number', () => {
  const failed = fightWith('troll');
  const miss = playRound(demoStory, failed.hero, failed.fight, 1, die(10));
  expect(miss).toMatchObject({ roll: { rolled: 10, needed: 11 }, dealt: 0, taken: 6 });
  expect(failed.fight).toMatchObject({ health: 6, enemyHealth: 22, round: 2, staggered: false });

  const passed = fightWith('troll');
  const hit = playRound(demoStory, passed.hero, passed.fight, 1, die(11));
  expect(hit).toMatchObject({ dealt: 2, taken: 0 });
  expect(passed.fight.staggered).toBe(true);
});

test('a 20 doubles the damage', () => {
  const { hero, fight } = fightWith('troll');
  expect(playRound(demoStory, hero, fight, 2, die(20)).dealt).toBe(10);
});

test('a tell overrides only the answers that differ', () => {
  const { hero, fight } = fightWith('troll', { tell: 'stomp' });
  const titles = CHOICE_ROWS.map((row) => currentAnswer(demoStory, hero, fight, row).title);
  expect(titles).toEqual(['Dive under the foot', 'Cut at the standing leg', 'Throw mud in its eyes', 'Run for it']);
});

test('a stagger lasts one round and lets the hero leave for free', () => {
  const { hero, fight } = fightWith('troll', { staggered: true });
  const escape = currentAnswer(demoStory, hero, fight, 4);
  expect(escape.success.years).toBeUndefined();
  expect(playRound(demoStory, hero, fight, 2, die(1))).toMatchObject({ dealt: 6, taken: 0 });
  expect(fight.staggered).toBe(false);
  expect(fight.tell).not.toBe('overhead');
});

test('the lantern works once per fight', () => {
  const { hero, fight } = fightWith('troll', {}, { lantern: 1 });
  expect(currentAnswer(demoStory, hero, fight, 3).title).toBe('Throw burning oil');
  playRound(demoStory, hero, fight, 3, die(19));
  expect(currentAnswer(demoStory, hero, { ...fight, tell: 'grab' }, 3).title).toBe('Throw mud in its eyes');
});

test('the troll changes its tells at half health', () => {
  const { hero, fight } = fightWith('troll', { enemyHealth: 12 });
  expect(playRound(demoStory, hero, fight, 2, die(19)).turnedAngry).toContain('roars');
  expect(['post', 'charge']).toContain(fight.tell);
});

test('damage doubles every round from round 5', () => {
  for (const [round, dealt] of [
    [4, 5],
    [5, 10],
    [6, 20],
  ] as const) {
    const { hero, fight } = fightWith('troll', { round, health: 100 });
    expect(playRound(demoStory, hero, fight, 2, die(19)).dealt).toBe(dealt);
  }
});

test('running costs 2 years and ends the fight', () => {
  const { hero } = fightWith('troll');
  const { game, choose } = gameWith(hero);
  expect(game.view('ip', 4).count).toEqual({ online: 2, max: 84 });
  expect(choose(4)).toContain('You are 18 now');
  expect(game.view('ip', 0).title.text).toBe('The Old Mill');
});

test('running at 99 is a death of old age', () => {
  const { hero } = fightWith('wolf');
  hero.age = 99;
  const { game, choose } = gameWith(hero);
  expect(choose(4)).toContain('Your life ends at 101');
  expect(game.view('ip', 0).hover.join()).toContain('Your parent lived to be 101.');
});

test('losing kills the hero, and the heir gets an heirloom and the family progress', () => {
  const { hero } = fightWith('troll', { health: 1 }, { wolfBeaten: 1, millerKey: 1 });
  const { game, choose } = gameWith(hero, { random: die(2) });
  const death = choose(1);
  expect(death).toContain('You rolled 2. You needed 11.');
  expect(death).toContain('Passed on: Notched sword (+5% on every roll)');

  const story = game.view('ip', 0);
  expect(story.count.online).toBe(16);
  expect(story.hover.join('\n')).toContain('Your parent died at 16');
  expect(story.hover.join(' ')).toContain('Notched sword');
  expect(death).toContain('grew up in a camp by the bridge');
  expect(story.title.text).toBe('Camp by the Bridge');
  choose(3);
  expect(game.view('ip', 3).title.text).toBe('Face the troll');
});

test('a beaten troll stays beaten for the heir', () => {
  const { hero, fight } = fightWith('troll', { enemyHealth: 1 }, { wolfBeaten: 1 });
  hero.scene = 'bridge';
  expect(playRound(demoStory, hero, fight, 2, die(19)).end).toBe('win');
  expect(hero.fight).toBeUndefined();
  const { heir } = raiseHeir(demoStory, hero, '', () => 0);
  expect(heir.scene).toBe('greywood');
  heir.scene = 'bridge';
  expect(gameWith(heir).choose(3)).toContain('The planks rise');
});

test('heirlooms repeat only after the family has all of them, and their bonuses add up', () => {
  let hero = newHero('outside', 'Alice');
  const names: string[] = [];
  for (let i = 0; i < 3; i++) {
    const { heir, heirloom } = raiseHeir(demoStory, hero, '', () => 0);
    names.push(heirloom!.name);
    hero = heir;
  }
  expect(names).toEqual(['Patched coat', 'Lucky coin', 'Patched coat']);
  expect(heirloomBonus(demoStory, hero)).toEqual({ health: 6, roll: 1 });
});

test('a fight survives a restart, and a removed enemy or tell ends it', () => {
  const { hero } = fightWith('troll', { health: 7, round: 3 });
  hero.scene = 'bridge';
  const { game, saves, choose } = gameWith(hero, { random: die(12) });
  choose(1);
  const before = game.view('ip', 0);
  expect(before.detail).toMatchObject({ text: 'It staggers, one hand on the railing.' });

  expect(createGame(demoStory, saves).view('ip', 0)).toEqual(before);

  const withoutTroll = createGame({ ...demoStory, enemies: {} }, saves);
  expect(withoutTroll.view('ip', 0).title.text).toBe('The Toll Bridge');

  const troll = demoStory.enemies.troll!;
  const calmTroll = { ...troll, tells: troll.tells.filter(({ id }) => id !== 'overhead') };
  const withoutTell = createGame({ ...demoStory, enemies: { troll: calmTroll } }, saves);
  expect(withoutTell.view('ip', 0).title.text).toBe('The Toll Bridge');
});

test('fight text fits its row, and every scene a fight leads to exists', () => {
  for (const enemy of Object.values(demoStory.enemies)) {
    const { win, staggered, answers } = enemy;
    const texts = [staggered.text, ...allTells(enemy).map(({ text }) => text)];
    for (const text of texts) expect(text.length).toBeLessThanOrEqual(45);
    if (win.goTo) expect(demoStory.scenes).toHaveProperty(win.goTo);

    const groups: Partial<Answers>[] = [answers, staggered.answers];
    for (const tell of allTells(enemy)) groups.push(tell.answers ?? {});
    for (const { variants, otherwise } of groups.flatMap((group) => Object.values(group))) {
      for (const { title, detail } of [...variants, otherwise]) {
        expect(title.length).toBeLessThanOrEqual(44);
        expect(detail.length).toBeLessThanOrEqual(39);
      }
    }
  }
});

test('a 20 only announces double damage when the answer deals damage', () => {
  const game = createGame(demoStory, createSaves(':memory:').forStory(1), () => 0.999);
  const account = { uuid: 'crit', name: 'Crit' };
  const choose = (row: RowIndex) => {
    game.view('ip', row);
    return JSON.stringify(game.join('ip', row, account));
  };
  choose(0);
  choose(4);
  const dodge = choose(1);
  expect(dodge).toContain('You rolled 20');
  expect(dodge).not.toContain('Double damage');
  expect(choose(1)).toContain('Double damage');
});

test('the odds are whole numbers for every roll', () => {
  for (let needed = 2; needed <= 20; needed++) expect(chance(needed)).toBe((21 - needed) * 5);
});
