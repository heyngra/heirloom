import { allVersions, DEATH, DEFAULTS, STAGGERED, WIN } from '../server/checks.ts';
import { angryHealth, heroHealth, startFight, type RoundOutcome } from '../server/fight.ts';
import {
  currentVersion,
  DICE_SIDES,
  findTell,
  LOWEST_NEEDED,
  newHero,
  sliceName,
  type Answers,
  type Conditions,
  type Enemy,
  type Hero,
  type Story,
  type StoryData,
  type Versions,
} from '../server/story.ts';

export const HERO_NAME = 'Edric';
const HERO_AGE = 34;
export const ORDINARY_HIT = DICE_SIDES - 1;

export const firstScene = ({ scenes }: StoryData) => Object.keys(scenes)[0]!;

export const enemyIcon = ({ picture, icon }: Pick<Enemy, 'picture' | 'icon'>) => (picture ? sliceName(picture, 1) : icon);

type Condition = Conditions[string];

const valueFor = ({ min, max }: Condition) => min ?? Math.min(0, max ?? 0);

export const heroWhoSees = <T>(scene: string, versions: Versions<T>, index: number) => {
  const hero = newHero(scene, HERO_NAME);
  hero.age = HERO_AGE;
  const set = (name: string, value: number) => {
    if (name === 'generation') hero.generation = Math.max(1, value);
    else hero.variables[name] = value;
  };
  const wanted = versions.variants[index]?.when ?? {};
  for (const [name, condition] of Object.entries(wanted)) set(name, valueFor(condition));

  for (const { when } of versions.variants.slice(0, index)) {
    if (currentVersion<unknown>(versions, hero) === allVersions(versions)[index]) break;
    const free = Object.entries(when).find(([name]) => !(name in wanted));
    if (!free) continue;
    const [name, { min, max }] = free;
    set(name, max !== undefined ? max + 1 : (min ?? 0) - 1);
  }
  return hero;
};

export const answersOf = (enemy: Enemy, tell: string): Partial<Answers> => {
  if (tell === DEFAULTS) return enemy.answers;
  if (tell === STAGGERED) return enemy.staggered.answers;
  return findTell(enemy, tell)?.answers ?? {};
};

export const isTell = (tell: string) => ![DEFAULTS, STAGGERED, WIN, DEATH].includes(tell);

export const stageFight = (story: Story, hero: Hero, enemyId: string, tell: string) => {
  const enemy = story.enemies[enemyId]!;
  const fight = startFight(story, hero, enemyId, () => 0);
  if (isTell(tell)) fight.tell = tell;
  if (enemy.angry?.tells.some(({ id }) => id === tell)) fight.enemyHealth = angryHealth(enemy);
  fight.staggered = tell === STAGGERED;
  return fight;
};

export const lastRound = (story: Story, hero: Hero, enemy: Enemy, end: 'win' | 'death'): RoundOutcome => {
  const { success, roll } = enemy.answers.strike.otherwise;
  const won = end === 'win';
  return {
    strike: won || !roll ? success : roll.failure,
    roll: roll && { rolled: won ? ORDINARY_HIT : LOWEST_NEEDED, needed: roll.needs },
    dealt: won ? (success.deals ?? 0) : 0,
    taken: won ? 0 : heroHealth(story, hero),
    hit: won ? undefined : enemy.tells[0]?.hit,
    end,
    received: [],
  };
};

export const summarize = (text: string) => text.replace(/\*([^*]+)\*/g, '$1').replace(/\s+/g, ' ');
