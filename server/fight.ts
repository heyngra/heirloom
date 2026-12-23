import { heirloomBonus } from './heirs.ts';
import type { ChoiceRow } from './rows.ts';
import {
  applyEffects,
  currentVersion,
  DICE_SIDES,
  findTell,
  LIFESPAN,
  LOWEST_NEEDED,
  pickRandom,
  SLOTS,
  type Answer,
  type Enemy,
  type Fight,
  type Hero,
  type Random,
  type Story,
  type Strike,
  type Tell,
} from './story.ts';

export type RoundOutcome = {
  strike: Strike;
  roll?: { rolled: number; needed: number };
  dealt: number;
  taken: number;
  hit?: string;
  turnedAngry?: string;
  end?: 'win' | 'leave' | 'death';
  received: string[];
};

const HERO_HEALTH = 12;
const LAST_NORMAL_ROUND = 4;
const CRITICAL_MULTIPLIER = 2;
export const SIDE_PERCENT = 100 / DICE_SIDES;

export const heroHealth = (story: Story, hero: Hero) => HERO_HEALTH + heirloomBonus(story, hero).health;

export const enemyOf = (story: Story, id: string) => {
  const enemy = story.enemies[id];
  if (!enemy) throw new Error(`Unknown enemy: ${id}`);
  return enemy;
};

export const damageMultiplier = (round: number) => 2 ** Math.max(0, round - LAST_NORMAL_ROUND);

export const damageTaken = ({ damage }: Tell, { takes = 0 }: Strike, multiplier: number) => Math.round(damage * takes * multiplier);

export const neededRoll = (story: Story, hero: Hero, { roll }: Answer) =>
  roll && Math.max(LOWEST_NEEDED, roll.needs - heirloomBonus(story, hero).roll);

export const chance = (needed: number) => (DICE_SIDES + 1 - needed) * SIDE_PERCENT;

export const angryHealth = ({ health }: Enemy) => Math.floor(health / 2);
const angerOf = ({ health, angry }: Enemy, { enemyHealth }: Fight) => (enemyHealth * 2 <= health ? angry : undefined);

const nextTell = (tells: Tell[], random: Random, previous?: string) => {
  const others = tells.filter(({ id }) => id !== previous);
  return pickRandom(others.length > 0 ? others : tells, random);
};

export const startFight = (story: Story, hero: Hero, enemyId: string, random: Random) => {
  const enemy = enemyOf(story, enemyId);
  const fight: Fight = {
    enemy: enemyId,
    enemyHealth: enemy.health,
    health: heroHealth(story, hero),
    round: 1,
    tell: nextTell(enemy.tells, random).id,
    staggered: false,
    used: [],
  };
  hero.fight = fight;
  return fight;
};

export const fightExists = (story: Story, fight: Fight) => {
  const enemy = story.enemies[fight.enemy];
  return enemy !== undefined && findTell(enemy, fight.tell) !== undefined;
};

export const currentTell = (enemy: Enemy, fight: Fight): Tell => {
  if (fight.staggered) return { id: fight.tell, damage: 0, hit: '', ...enemy.staggered };
  const tell = findTell(enemy, fight.tell);
  if (!tell) throw new Error(`Unknown tell: ${fight.tell}`);
  return tell;
};

export const currentAnswer = (story: Story, hero: Hero, fight: Fight, row: ChoiceRow): Answer => {
  const enemy = enemyOf(story, fight.enemy);
  const slot = SLOTS[row - 1]!;
  const { variants, otherwise } = currentTell(enemy, fight).answers?.[slot] ?? enemy.answers[slot];
  return currentVersion({ variants: variants.filter(({ once }) => !once || !fight.used.includes(once)), otherwise }, hero);
};

export const playRound = (story: Story, hero: Hero, fight: Fight, row: ChoiceRow, random: Random) => {
  const enemy = enemyOf(story, fight.enemy);
  const tell = currentTell(enemy, fight);
  const answer = currentAnswer(story, hero, fight, row);
  const needed = neededRoll(story, hero, answer);
  const rolled = 1 + Math.floor(random() * DICE_SIDES);
  const strike = answer.roll && rolled < needed! ? answer.roll.failure : answer.success;
  const isCritical = needed !== undefined && rolled === DICE_SIDES;

  const multiplier = damageMultiplier(fight.round);
  const dealt = (strike.deals ?? 0) * multiplier * (isCritical ? CRITICAL_MULTIPLIER : 1);
  const wasAngry = angerOf(enemy, fight) !== undefined;
  fight.enemyHealth = Math.max(0, fight.enemyHealth - dealt);

  const taken = fight.enemyHealth === 0 ? 0 : damageTaken(tell, strike, multiplier);
  fight.health = Math.max(0, fight.health - taken);

  const received = applyEffects(story, hero, strike);
  const hasDied = fight.health === 0 || hero.age >= LIFESPAN;
  const outcome: RoundOutcome = {
    strike,
    roll: needed === undefined ? undefined : { rolled, needed },
    dealt,
    taken,
    hit: taken > 0 ? tell.hit : undefined,
    end: hasDied ? 'death' : fight.enemyHealth === 0 ? 'win' : strike.ends,
    received,
  };

  if (outcome.end) {
    delete hero.fight;
    if (outcome.end === 'win') received.push(...applyEffects(story, hero, enemy.win));
    return outcome;
  }

  if (answer.once) fight.used.push(answer.once);
  const anger = angerOf(enemy, fight);
  if (anger && !wasAngry) outcome.turnedAngry = anger.text;
  fight.round++;
  fight.staggered = strike.staggers ?? false;
  if (!fight.staggered) fight.tell = nextTell((anger ?? enemy).tells, random, fight.tell).id;
  return outcome;
};
