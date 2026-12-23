import { matches, newHero, startingPlace, type Heirloom, type Hero, type Random, type StartingPlace, type Story } from './story.ts';

export type Succession = { heir: Hero; place: StartingPlace; heirloom?: Heirloom };

export const ownedHeirlooms = (story: Story, hero: Hero) =>
  story.heirlooms.map((heirloom) => ({ heirloom, count: hero.variables[heirloom.id] ?? 0 })).filter(({ count }) => count > 0);

export const heirloomBonus = (story: Story, hero: Hero) => {
  const owned = ownedHeirlooms(story, hero);
  const sum = (bonus: 'health' | 'roll') => owned.reduce((total, { heirloom, count }) => total + (heirloom[bonus] ?? 0) * count, 0);
  return { health: sum('health'), roll: sum('roll') };
};

const nextHeirloom = ({ heirlooms }: Story, { variables }: Hero): Heirloom | undefined => {
  const count = ({ id }: Heirloom) => variables[id] ?? 0;
  return heirlooms.filter(({ when }) => matches(when, variables)).sort((a, b) => count(a) - count(b))[0];
};

export const raiseHeir = (story: Story, hero: Hero, causeOfDeath: string, random: Random): Succession => {
  const generation = hero.generation + 1;
  const variables = { ...hero.variables };
  const heirloom = nextHeirloom(story, hero);
  if (heirloom) variables[heirloom.id] = (variables[heirloom.id] ?? 0) + 1;

  const place = startingPlace(story, { generation, variables }, random);
  return { heir: { ...newHero(place.scene, hero.name), generation, variables, memories: [causeOfDeath] }, place, heirloom };
};
