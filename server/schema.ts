import { Type as t, type Static, type TSchema } from '@sinclair/typebox';
import { DICE_SIDES, LOWEST_NEEDED, NAME_LETTERS } from './story.ts';

const MAX_ICON_LETTERS = 100_000;

const Conditions = t.Record(t.String(), t.Object({ min: t.Optional(t.Number()), max: t.Optional(t.Number()) }));

const Versions = <T extends TSchema>(version: T) =>
  t.Object({ variants: t.Array(t.Intersect([version, t.Object({ when: Conditions })])), otherwise: version });

const Variables = t.Record(t.String(), t.Number());

const Effects = t.Object({
  result: t.String(),
  years: t.Optional(t.Integer({ minimum: 0 })),
  set: t.Optional(Variables),
  goTo: t.Optional(t.String()),
  memory: t.Optional(t.String()),
});

const Label = t.Object({ title: t.String(), detail: t.String(), icon: t.String(), hover: t.Optional(t.String()) });

const ChoiceVersion = t.Intersect([Label, Effects, t.Object({ fight: t.Optional(t.String()) })]);

const Choice = t.Intersect([t.Object({ id: t.String() }), Versions(ChoiceVersion)]);

const Scene = t.Object({
  name: t.String(),
  summary: t.String(),
  description: t.String(),
  icon: t.String(),
  picture: t.Optional(t.String()),
  choices: t.Tuple([Choice, Choice, Choice, Choice]),
});

const Strike = t.Intersect([
  Effects,
  t.Object({
    deals: t.Optional(t.Number({ minimum: 0 })),
    takes: t.Optional(t.Number({ minimum: 0 })),
    staggers: t.Optional(t.Boolean()),
    ends: t.Optional(t.Union([t.Literal('win'), t.Literal('leave')])),
  }),
]);

const Answer = t.Intersect([
  Label,
  t.Object({
    success: Strike,
    roll: t.Optional(t.Object({ needs: t.Integer({ minimum: LOWEST_NEEDED, maximum: DICE_SIDES }), failure: Strike })),
    once: t.Optional(t.String()),
  }),
]);

const Answers = t.Object({
  avoid: Versions(Answer),
  strike: Versions(Answer),
  trick: Versions(Answer),
  leave: Versions(Answer),
});

const Tell = t.Object({
  id: t.String(),
  text: t.String(),
  damage: t.Number({ minimum: 0 }),
  hit: t.String(),
  answers: t.Optional(t.Partial(Answers)),
});

const Enemy = t.Object({
  name: t.String(),
  description: t.String(),
  icon: t.String(),
  picture: t.Optional(t.String()),
  health: t.Integer({ minimum: 1 }),
  answers: Answers,
  tells: t.Array(Tell),
  staggered: t.Object({ text: t.String(), answers: Answers }),
  angry: t.Optional(t.Object({ text: t.String(), tells: t.Array(Tell) })),
  win: Effects,
  death: t.Object({ result: t.String(), set: t.Optional(Variables) }),
});

const Heirloom = t.Object({
  id: t.String(),
  name: t.String(),
  when: Conditions,
  passedOn: t.String(),
  health: t.Optional(t.Integer()),
  roll: t.Optional(t.Integer()),
});

const StartingPlace = t.Object({ scene: t.String(), upbringing: t.String() });

export const StoryData = t.Object({
  titlePicture: t.String(),
  starts: Versions(t.Object({ places: t.Array(StartingPlace, { minItems: 1 }) })),
  scenes: t.Record(t.String(), Scene),
  items: t.Record(t.String(), t.String()),
  enemies: t.Record(t.String(), Enemy),
  heirlooms: t.Array(Heirloom),
  layout: t.Record(t.String(), t.Object({ x: t.Number(), y: t.Number() })),
});

export const StoryName = t.String({ minLength: 1, maxLength: NAME_LETTERS });

export const IconFiles = t.Record(t.String({ pattern: '^[a-z0-9][a-z0-9-]{0,40}$' }), t.String({ maxLength: MAX_ICON_LETTERS }), {
  additionalProperties: false,
});

export const StoryFile = t.Object({ heirloom: t.Literal(1), name: StoryName, story: StoryData, images: IconFiles });

const Fight = t.Object({
  enemy: t.String(),
  enemyHealth: t.Number(),
  health: t.Number(),
  round: t.Number(),
  tell: t.String(),
  staggered: t.Boolean(),
  used: t.Array(t.String()),
});

export const Hero = t.Object({
  name: t.String(),
  generation: t.Number(),
  age: t.Number(),
  scene: t.String(),
  variables: Variables,
  memories: t.Array(t.String()),
  fight: t.Optional(Fight),
});

export type Conditions = Static<typeof Conditions>;
export type Versions<T> = { variants: (T & { when: Conditions })[]; otherwise: T };
export type Variables = Static<typeof Variables>;
export type Effects = Static<typeof Effects>;
export type ChoiceVersion = Static<typeof ChoiceVersion>;
export type Choice = Static<typeof Choice>;
export type Scene = Static<typeof Scene>;
export type Strike = Static<typeof Strike>;
export type Answer = Static<typeof Answer>;
export type Answers = Static<typeof Answers>;
export type Tell = Static<typeof Tell>;
export type Enemy = Static<typeof Enemy>;
export type Heirloom = Static<typeof Heirloom>;
export type StartingPlace = Static<typeof StartingPlace>;
export type StoryData = Static<typeof StoryData>;
export type StoryFile = Static<typeof StoryFile>;
export type Fight = Static<typeof Fight>;
export type Hero = Static<typeof Hero>;
