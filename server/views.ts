import {
  chance,
  currentAnswer,
  currentTell,
  damageMultiplier,
  damageTaken,
  enemyOf,
  heroHealth,
  neededRoll,
  SIDE_PERCENT,
  type RoundOutcome,
} from './fight.ts';
import { ownedHeirlooms, type Succession } from './heirs.ts';
import type { ChoiceRow, RowIndex } from './rows.ts';
import {
  carriedItems,
  currentScene,
  currentVersion,
  DICE_SIDES,
  LIFESPAN,
  sliceName,
  type Fight,
  type Heirloom,
  type Hero,
  type Outcome,
  type Story,
  type Strike,
  type Tell,
} from './story.ts';
import { code, colored, countOf, hoverLines, prose, text, type Text } from './text.ts';

export type RowView = {
  title: Text;
  detail: Text;
  icon: string;
  count: { online: number; max: number };
  hover: string[];
};

const TITLE_LINES = [
  ['Heirloom', "A hundred years. Then your child's turn."],
  ['One life lasts 100 years.', 'Big decisions make you older.'],
  ['When you die, your heir takes over.', 'They keep what you owned and learned.'],
  ['Your grave stays where you fell.', 'Other players will walk past it.'],
  ['Join any of these to begin.', 'Then press Refresh.'],
] as const;

const HOW_TO_PLAY = [
  `${code.gold}How to play`,
  ...hoverLines('gray', 'The first row shows where you are. The other four are choices.'),
  ...hoverLines('gray', 'Join a choice to pick it, read what happens, go back and press Refresh.'),
  ...hoverLines('gray', 'Point at the numbers on the right of any row to learn more.'),
];

const MEMORIES_SHOWN = 2;
const BAR_LENGTH = 20;
const GOOD_ODDS = 65;
const FAIR_ODDS = 45;

const image = (story: Story, picture: string | undefined, row: RowIndex, icon: string) =>
  story.images[picture ? sliceName(picture, row) : icon] ?? '';

export const titleView = (story: Story, row: RowIndex): RowView => {
  const [title, detail] = TITLE_LINES[row];
  return {
    title: colored(row === 0 ? 'gold' : 'white', title),
    detail: colored('gray', detail),
    icon: image(story, story.titlePicture, row, ''),
    count: { online: 0, max: LIFESPAN },
    hover: HOW_TO_PLAY,
  };
};

const belongings = (story: Story, hero: Hero) => {
  const heirlooms = ownedHeirlooms(story, hero).map(({ heirloom, count }) => (count > 1 ? `${heirloom.name} x${count}` : heirloom.name));
  return [...carriedItems(story, hero.variables), ...heirlooms].join(', ') || 'nothing';
};

const agedText = (hero: Hero, years = 0) =>
  years > 0 ? [colored('red', `\n${countOf(years, 'year')} older. You are ${hero.age} now.`)] : [];

const receivedText = (items: string[]) => items.map((item) => colored('green', `\nYou received: ${item}`));

export const storyView = (story: Story, hero: Hero): RowView => {
  const scene = currentScene(story, hero);
  return {
    title: colored('gold', scene.name),
    detail: colored('gray', scene.summary),
    icon: image(story, scene.picture, 0, scene.icon),
    count: { online: hero.age, max: LIFESPAN },
    hover: [
      `${code.gold}${scene.name}`,
      ...hoverLines('white', scene.description),
      '',
      `${code.yellow}${hero.name}, age ${hero.age}`,
      ...hoverLines('gray', `Carrying: ${belongings(story, hero)}`),
      ...hero.memories.slice(0, MEMORIES_SHOWN).flatMap((memory) => hoverLines('dark', memory)),
    ],
  };
};

const costColor = (years: number) => (years > 0 ? 'red' : 'gray');

export const choiceView = (story: Story, hero: Hero, row: ChoiceRow): RowView => {
  const { choices, picture } = currentScene(story, hero);
  const choice = choices[row - 1]!;
  const version = currentVersion(choice, hero);
  const years = version.years ?? 0;
  const yearsLeft = LIFESPAN - hero.age;
  const picks = hero.variables[choice.id] ?? 0;

  const hover = [`${code.yellow}${version.title}`, ...hoverLines('white', version.hover ?? version.detail)];
  hover.push(years > 0 ? `${code.red}Costs ${years} of your ${countOf(yearsLeft, 'remaining year')}` : `${code.gray}Costs no time`);
  if (picks > 0) hover.push(`${code.dark}Tried ${countOf(picks, 'time')} in your ${hero.generation > 1 ? 'family' : 'life'}`);
  while (hover.length < years) hover.push('');

  return {
    title: colored('white', version.title),
    detail: colored(costColor(years), version.detail),
    icon: image(story, picture, row, version.icon),
    count: { online: years, max: yearsLeft },
    hover,
  };
};

export const outcomeText = (hero: Hero, { version, received }: Outcome) => {
  const changes = [...agedText(hero, version.years), ...receivedText(received)];
  if (changes.length > 0) changes.unshift(text('\n'));
  return text(prose(version.result), ...changes);
};

export const heroSheet = (story: Story, hero: Hero) => {
  const scene = currentScene(story, hero);
  const memories = hero.memories.length > 0 ? ['\n\n', colored('yellow', 'You remember'), `\n${hero.memories.join('\n')}`] : [];
  return text(
    colored('gold', `${hero.name}, age ${hero.age} of ${LIFESPAN}`),
    colored('gray', `\nGeneration ${hero.generation}`),
    `\n\n${scene.name}\n${scene.description}\n\n`,
    colored('yellow', 'Carrying: '),
    belongings(story, hero),
    ...memories,
  );
};

const bar = (color: string, health: number, max: number) => {
  const full = Math.ceil((health / max) * BAR_LENGTH);
  return [colored(color, '|'.repeat(full)), colored('dark_gray', '|'.repeat(BAR_LENGTH - full))];
};

const FULL_BAR = '|'.repeat(BAR_LENGTH);
export const healthBarsText = (name: string) => `${name} ${FULL_BAR}  You ${FULL_BAR}`;

const healthBars = (story: Story, hero: Hero, fight: Fight) => {
  const enemy = enemyOf(story, fight.enemy);
  return text(
    colored('gold', `${enemy.name} `),
    ...bar('red', fight.enemyHealth, enemy.health),
    colored('white', '  You '),
    ...bar('green', fight.health, heroHealth(story, hero)),
  );
};

export const enemyView = (story: Story, hero: Hero, fight: Fight): RowView => {
  const enemy = enemyOf(story, fight.enemy);
  const tell = currentTell(enemy, fight);
  const multiplier = damageMultiplier(fight.round);
  const hover = [
    `${code.gold}${enemy.name}`,
    ...hoverLines('white', enemy.description),
    '',
    ...hoverLines('yellow', tell.text),
    `${code.red}${enemy.name}: ${fight.enemyHealth} of ${enemy.health} health`,
    `${code.green}You: ${fight.health} of ${heroHealth(story, hero)} health`,
    `${code.gray}Round ${fight.round}`,
  ];
  if (multiplier > 1) hover.push(`${code.red}All damage is now x${multiplier}`);
  return {
    title: healthBars(story, hero, fight),
    detail: colored('yellow', tell.text),
    icon: image(story, enemy.picture, 0, enemy.icon),
    count: { online: hero.age, max: LIFESPAN },
    hover,
  };
};

const strikeSummary = (strike: Strike, tell: Tell, multiplier: number) => {
  const { deals, staggers, ends, years } = strike;
  const taken = damageTaken(tell, strike, multiplier);
  return [
    deals && `deal ${deals * multiplier}`,
    staggers && 'stagger it',
    ends === 'win' && 'win the fight',
    ends === 'leave' && 'get away',
    years && `lose ${countOf(years, 'year')}`,
    taken > 0 ? `take ${taken}` : 'take no damage',
  ]
    .filter(Boolean)
    .join(', ');
};

export const answerView = (story: Story, hero: Hero, fight: Fight, row: ChoiceRow): RowView => {
  const enemy = enemyOf(story, fight.enemy);
  const answer = currentAnswer(story, hero, fight, row);
  const needed = neededRoll(story, hero, answer);
  const odds = needed === undefined ? 100 : chance(needed);
  const oddsColor = odds >= GOOD_ODDS ? 'green' : odds >= FAIR_ODDS ? 'yellow' : 'red';
  const years = answer.success.years ?? 0;
  const describe = (strike: Strike) => strikeSummary(strike, currentTell(enemy, fight), damageMultiplier(fight.round));

  const hover = [`${code.yellow}${answer.title}`, ...hoverLines('white', answer.hover ?? answer.detail)];
  if (answer.roll) {
    hover.push(`${code[oddsColor]}Roll ${needed} or more on a d20 (${odds}%)`);
    hover.push(...hoverLines('green', `Success: ${describe(answer.success)}`));
    hover.push(...hoverLines('red', `Failure: ${describe(answer.roll.failure)}`));
  } else {
    hover.push(...hoverLines('green', `Always works: ${describe(answer.success)}`));
  }

  return {
    title: colored('white', answer.title),
    detail: text(colored(oddsColor, `${odds}% `), colored(costColor(years), answer.detail)),
    icon: image(story, enemy.picture, row, answer.icon),
    count: { online: years, max: LIFESPAN - hero.age },
    hover,
  };
};

export const tellText = (story: Story, fight: Fight) => colored('yellow', `\n\n${currentTell(enemyOf(story, fight.enemy), fight).text}`);

export const roundText = (story: Story, hero: Hero, fight: Fight, outcome: RoundOutcome) => {
  const enemy = enemyOf(story, fight.enemy);
  const { strike, roll, dealt, taken, hit, turnedAngry, end, received } = outcome;
  const parts: Text[] = [];

  if (roll) {
    const success = roll.rolled >= roll.needed;
    const verdict = roll.rolled === DICE_SIDES && dealt > 0 ? ' Double damage!' : success ? ' Success.' : ' Failure.';
    parts.push(colored(success ? 'green' : 'red', `You rolled ${roll.rolled}. You needed ${roll.needed}.${verdict}\n\n`));
  }
  parts.push(prose(strike.result));
  if (hit) parts.push(colored('red', ` ${hit}`));

  if (dealt > 0 || taken > 0) parts.push(text('\n'));
  if (dealt > 0) parts.push(colored('green', `\n${enemy.name} -${dealt}`));
  if (taken > 0) parts.push(colored('red', `\nYou -${taken}`));
  parts.push(...agedText(hero, strike.years));

  if (end === 'win') parts.push(text('\n\n'), { ...prose(enemy.win.result), color: 'green' });
  if (end === 'death' && fight.health === 0) parts.push(text('\n\n'), { ...prose(enemy.death.result), color: 'gray' });
  parts.push(...receivedText(received));
  if (end) return text(...parts);

  if (turnedAngry) parts.push(colored('red', `\n\n${turnedAngry}`));
  parts.push(text('\n\n', healthBars(story, hero, fight)), tellText(story, fight));
  const multiplier = damageMultiplier(fight.round);
  if (multiplier > 1) parts.push(colored('red', `\nYou are both desperate. All damage is now x${multiplier}.`));
  return text(...parts);
};

const heirloomEffect = ({ health, roll }: Heirloom) =>
  [health && `+${health} health`, roll && `+${roll * SIDE_PERCENT}% on every roll`].filter(Boolean).join(', ');

export const deathText = (hero: Hero, { heir, place, heirloom }: Succession) => {
  const passedOn = heirloom
    ? [
        colored('green', `\nPassed on: ${heirloom.name} (${heirloomEffect(heirloom)})`),
        text('\n'),
        { ...prose(heirloom.passedOn), color: 'gray' as const },
      ]
    : [];
  return text(
    colored('gold', `\n\nYour life ends at ${hero.age}.`),
    ...passedOn,
    `\n\nYour heir is ${heir.age} and `,
    prose(place.upbringing),
    `. Press Refresh to go on as generation ${heir.generation}.`,
  );
};
