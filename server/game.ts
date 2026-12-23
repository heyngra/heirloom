import { enemyOf, fightExists, heroHealth, playRound, startFight } from './fight.ts';
import { raiseHeir } from './heirs.ts';
import type { Account } from './minecraft/session.ts';
import type { ChoiceRow, RowIndex } from './rows.ts';
import type { Player, StorySaves } from './saves.ts';
import { currentScene, newHero, pick, startingPlace, type Fight, type Hero, type Random, type Story } from './story.ts';
import { colored, text, type Text } from './text.ts';
import {
  answerView,
  choiceView,
  deathText,
  enemyView,
  heroSheet,
  outcomeText,
  roundText,
  storyView,
  tellText,
  titleView,
  type RowView,
} from './views.ts';

type Household = { player: Player; shownTurns: number[] };

const notice = (color: string, headline: string, advice: string) => text(colored(color, headline), `\n\n${advice}`);

export const createGame = (story: Story, saves: StorySaves, random: Random = Math.random) => {
  const players = new Map<string, Player>();
  const households = new Map<string, Household>();

  const fitToStory = (hero: Hero) => {
    const { fight } = hero;
    if (!story.scenes[hero.scene]) hero.scene = startingPlace(story, hero, random).scene;
    if (!fight) return;
    if (!fightExists(story, fight)) {
      delete hero.fight;
      return;
    }
    fight.enemyHealth = Math.min(fight.enemyHealth, enemyOf(story, fight.enemy).health);
    fight.health = Math.min(fight.health, heroHealth(story, hero));
  };

  const load = () => {
    players.clear();
    households.clear();
    for (const player of saves.players()) {
      fitToStory(player.hero);
      players.set(player.uuid, player);
    }
    for (const { ip, uuid } of saves.households()) {
      const player = players.get(uuid);
      if (player) households.set(ip, { player, shownTurns: [] });
    }
  };
  load();

  const enter = (ip: string, player: Player) => {
    households.set(ip, { player, shownTurns: [] });
    saves.saveHousehold(ip, player.uuid);
  };

  const succeed = (player: Player, result: Text, causeOfDeath: string) => {
    const { hero } = player;
    const succession = raiseHeir(story, hero, causeOfDeath, random);
    player.hero = succession.heir;
    return text(result, deathText(hero, succession));
  };

  const applyAnswer = (player: Player, fight: Fight, row: ChoiceRow) => {
    const { hero } = player;
    const { name, death } = enemyOf(story, fight.enemy);
    const outcome = playRound(story, hero, fight, row, random);
    const result = roundText(story, hero, fight, outcome);
    if (outcome.end !== 'death') return result;
    if (fight.health > 0) return succeed(player, result, `Your parent lived to be ${hero.age}.`);

    Object.assign(hero.variables, death.set);
    return succeed(player, result, `Your parent died at ${hero.age}, fighting the ${name}.`);
  };

  const applyChoice = (player: Player, row: ChoiceRow) => {
    const { hero } = player;
    const outcome = pick(story, hero, currentScene(story, hero).choices[row - 1]!);
    const result = outcomeText(hero, outcome);
    if (outcome.died) return succeed(player, result, `Your parent lived to be ${hero.age}.`);
    if (!outcome.version.fight) return result;
    return text(result, tellText(story, startFight(story, hero, outcome.version.fight, random)));
  };

  const beBorn = (ip: string, { uuid, name }: Account) => {
    const { scene } = startingPlace(story, { generation: 1, variables: {} }, random);
    const player = { uuid, hero: newHero(scene, name), turn: 0 };
    players.set(uuid, player);
    saves.savePlayer(player);
    enter(ip, player);
    return notice('gold', `${name}, you are ${player.hero.age}, the first of your line.`, 'Press Refresh to begin.');
  };

  return {
    playerCount: () => players.size,

    changeStory: (changedStory: Story, changedSaves: StorySaves) => {
      story = changedStory;
      saves = changedSaves;
      load();
    },

    view: (ip: string, row: RowIndex): RowView => {
      const household = households.get(ip);
      if (!household) return titleView(story, row);

      const { hero, turn } = household.player;
      household.shownTurns[row] = turn;
      if (hero.fight) return row === 0 ? enemyView(story, hero, hero.fight) : answerView(story, hero, hero.fight, row);
      return row === 0 ? storyView(story, hero) : choiceView(story, hero, row);
    },

    join: (ip: string, row: RowIndex, account: Account): Text => {
      const player = players.get(account.uuid);
      if (!player) return beBorn(ip, account);

      const household = households.get(ip);
      if (household?.player !== player) {
        enter(ip, player);
        return notice('gold', `Welcome back, ${account.name}.`, 'Nothing was chosen. Press Refresh to see your story.');
      }
      if (row === 0) return heroSheet(story, player.hero);
      if (household.shownTurns[row] !== player.turn) {
        return notice('yellow', 'This row is out of date.', 'Nothing was chosen. Press Refresh, then choose again.');
      }

      player.turn++;
      const { fight } = player.hero;
      const result = fight ? applyAnswer(player, fight, row) : applyChoice(player, row);
      saves.savePlayer(player);
      return result;
    },
  };
};

export type Game = ReturnType<typeof createGame>;
