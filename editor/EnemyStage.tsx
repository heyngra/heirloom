import { Fragment, type ReactNode } from 'react';
import { allVersions, DEATH, DEFAULTS, STAGGERED, WIN, type EnemyPlace } from '../server/checks.ts';
import { chance, playRound } from '../server/fight.ts';
import { CHOICE_ROWS, type ChoiceRow } from '../server/rows.ts';
import {
  allTells,
  currentVersion,
  DICE_SIDES,
  findTell,
  LOWEST_NEEDED,
  SLOTS,
  type Answer,
  type Answers,
  type Effects,
  type Slot,
  type Story,
  type StoryData,
  type Strike,
  type Versions,
} from '../server/story.ts';
import { answerView, enemyView, roundText } from '../server/views.ts';
import {
  clampVersion,
  ConditionFields,
  DeleteButton,
  Field,
  NumberField,
  Segments,
  Select,
  versionPart,
  type Option,
} from './controls.tsx';
import { AddEffect, EffectFields, EffectRows } from './effects.tsx';
import { EDITED, KickScreen, ProseEditor, Tooltip, TooltipEditor } from './minecraft.tsx';
import { answersOf, firstScene, heroWhoSees, isTell, lastRound, ORDINARY_HIT, stageFight } from './preview.ts';
import { iconPicker, Lower, PictureField, Rows, text, tooLong, VersionTabs, withEnemy, type RowTexts } from './stage-parts.tsx';
import { amountSetter, go, inside, part, setState, setter, useGameStory, useStore, type Part } from './store.ts';
import { freeCondition } from './Versions.tsx';

export const EnemyStage = ({ place }: { place: EnemyPlace }) => {
  const { story, output, failed } = useStore();
  const game = useGameStory();
  const { enemy: id } = place;
  const enemy = part(story, (draft) => draft.enemies[id]!);
  const isEnd = place.tell === WIN || place.tell === DEATH;
  const tell = isTell(place.tell) && !findTell(enemy.value, place.tell) ? DEFAULTS : place.tell;
  const shownTell = tell === DEFAULTS || isEnd ? enemy.value.tells[0]?.id : tell;
  if (shownTell === undefined)
    return (
      <section className="stage">
        <div className="line padded">No moves yet.</div>
      </section>
    );

  const row = place.slot ? SLOTS.indexOf(place.slot) + 1 : 0;
  const answers = (slot: Slot): Part<Versions<Answer>> => {
    const usual = enemy.value.answers[slot];
    return {
      value: answersOf(enemy.value, tell)[slot] ?? usual,
      edit: (recipe, group) =>
        enemy.edit((draft) => {
          const own = isTell(tell) ? (findTell(draft, tell)!.answers ??= {}) : answersOf(draft, tell);
          recipe((own[slot] ??= structuredClone(usual)));
        }, group),
    };
  };
  const slot = place.slot ?? 'avoid';
  const index = clampVersion(answers(slot).value, place.version);
  const hero = heroWhoSees<Answer>(firstScene(story), answers(slot).value, row === 0 ? Infinity : index);
  const fight = stageFight(game, hero, id, shownTell);

  const shownVersion = (name: keyof Answers) => {
    const versions = answers(name).value;
    return name === place.slot ? index : allVersions<Answer>(versions).indexOf(currentVersion<Answer>(versions, hero));
  };
  const answer = (name: keyof Answers) => versionPart<Answer>(answers(name), shownVersion(name));
  const views = [enemyView(game, hero, fight), ...CHOICE_ROWS.map((number) => answerView(game, hero, fight, number))];
  const tellText: Part<{ text: string }> =
    tell === STAGGERED ? inside(enemy, (draft) => draft.staggered) : inside(enemy, (draft) => findTell(draft, shownTell)!);
  const texts: RowTexts[] = [
    { detail: text(tellText, 'Move', 'text'), onIcon: iconPicker(enemy) },
    ...SLOTS.map((name, i) => ({
      title: text(answer(name), 'Title', 'title'),
      detail: text(answer(name), 'Second line', 'detail'),
      onIcon: iconPicker(answer(name), i + 1, enemy),
    })),
  ];
  const select = (next: number) => {
    const name = SLOTS[next - 1];
    go({ page: 'enemy', enemy: id, tell: isEnd ? DEFAULTS : tell, slot: name, version: name && shownVersion(name) });
  };

  let strip: ReactNode;
  let result: ReactNode;
  if (isEnd) {
    const end = tell === WIN ? 'win' : 'death';
    const ending = inside(enemy, (draft): Effects => draft[end]);
    const marked: Story = withEnemy(game, id, { [end]: { ...ending.value, result: EDITED } });
    if (end === 'death') fight.health = 0;
    strip = <EffectFields effects={ending} story={story} full={end === 'win'} />;
    result = (
      <KickScreen
        text={roundText(marked, hero, fight, lastRound(game, hero, enemy.value, end))}
        edited={<ProseEditor {...text(ending, 'Kick screen', 'result')} />}
      />
    );
  } else if (row === 0) {
    strip = <PictureField target={enemy} />;
    const marked: Story = withEnemy(game, id, { description: EDITED });
    result = (
      <Tooltip
        view={views[0]!}
        marked={enemyView(marked, hero, fight).hover}
        edited={<TooltipEditor {...text(enemy, 'Tooltip', 'description')} />}
      />
    );
  } else {
    const selected = answer(slot);
    const roll = selected.value.roll;
    const isFailure = failed && roll !== undefined;
    const strike = inside(selected, (draft): Strike => (isFailure ? draft.roll!.failure : draft.success));
    strip = <AnswerStrip place={{ ...place, tell, version: index }} enemy={enemy} versions={answers(slot)} answer={selected} />;

    const marked = (changed: Answer): Story => {
      const versions = { ...answersOf(enemy.value, tell), [slot]: { variants: [], otherwise: changed } };
      const { staggered } = enemy.value;
      if (tell === STAGGERED) return withEnemy(game, id, { staggered: { ...staggered, answers: { ...staggered.answers, ...versions } } });
      return withEnemy(game, id, {
        tells: allTells(enemy.value).map((other) => (other.id === shownTell ? { ...other, answers: versions } : other)),
      });
    };
    if (output === 'tooltip') {
      const hover = answerView(marked({ ...selected.value, hover: EDITED }), hero, fight, row as ChoiceRow).hover;
      result = (
        <Tooltip
          view={views[row]!}
          marked={hover}
          edited={<TooltipEditor {...text(selected, 'Tooltip', 'hover')} fallback={selected.value.detail} />}
        />
      );
    } else {
      const edited = { ...strike.value, result: EDITED };
      const shown = marked(isFailure ? { ...selected.value, roll: { ...roll, failure: edited } } : { ...selected.value, success: edited });
      const side = isFailure ? 1 : Math.max(ORDINARY_HIT, roll?.needs ?? 0);
      const player = structuredClone(hero);
      const round = player.fight!;
      const outcome = playRound(shown, player, round, row as ChoiceRow, () => (side - 1) / DICE_SIDES);
      result = (
        <KickScreen text={roundText(shown, player, round, outcome)} edited={<ProseEditor {...text(strike, 'Kick screen', 'result')} />} />
      );
    }
  }

  return (
    <section className="stage">
      <Rows views={views} texts={texts} selected={isEnd ? undefined : row} onSelect={select} />
      <Lower
        settings={strip}
        only={isEnd ? 'Kick screen' : row === 0 ? 'Tooltip' : undefined}
        warning={isEnd ? undefined : tooLong(texts[row]!, views[row]!)}
        hasRoll={!isEnd && row > 0 && answer(slot).value.roll !== undefined}
      >
        <Fragment key={`${id} ${tell} ${row} ${index} ${output} ${failed}`}>{result}</Fragment>
      </Lower>
    </section>
  );
};

const EVEN_ODDS = DICE_SIDES / 2 + 1;

const TAKES: Option[] = [
  { value: '0', label: 'nothing' },
  { value: '0.5', label: 'half the hit' },
  { value: '1', label: 'the full hit' },
];

const THEN: Option[] = [
  { value: '', label: 'nothing' },
  { value: 'staggers', label: 'it staggers' },
  { value: 'win', label: 'hero wins' },
  { value: 'leave', label: 'hero escapes' },
];

type AnswerStripProps = {
  place: EnemyPlace;
  enemy: Part<StoryData['enemies'][string]>;
  versions: Part<Versions<Answer>>;
  answer: Part<Answer>;
};

const AnswerStrip = ({ place, enemy, versions, answer }: AnswerStripProps) => {
  const { story } = useStore();
  const slot = place.slot!;
  const { roll, once } = answer.value;
  const { variants } = versions.value;
  const index = place.version!;
  const isMove = isTell(place.tell);
  const isUsual = isMove && !answersOf(enemy.value, place.tell)[slot];

  const setUsual = (kind: string) => {
    if (kind === 'own') versions.edit(() => {});
    else enemy.edit((draft) => void delete findTell(draft, place.tell)!.answers?.[slot]);
    go({ ...place, version: undefined });
  };
  const addAnswerVersion = () => {
    versions.edit(
      (draft) =>
        void draft.variants.push({ ...structuredClone(versions.value.otherwise), when: freeCondition(variants, Object.keys(story.items)) }),
    );
    go({ ...place, version: variants.length });
  };
  const removeVersion = () => {
    versions.edit((draft) => void draft.variants.splice(index, 1));
    go({ ...place, version: undefined });
  };
  const setRoll = (kind: string) =>
    answer.edit((draft) => {
      if (kind === 'always') delete draft.roll;
      else draft.roll = { needs: EVEN_ODDS, failure: { result: '', takes: 1 } };
    });
  const isOnce = once !== undefined;

  return (
    <>
      {isMove && (
        <Field label="Answer">
          <Segments
            value={isUsual ? 'usual' : 'own'}
            items={[
              ['usual', 'Usual'],
              ['own', 'Only this move'],
            ]}
            onPick={setUsual}
          />
          <span className="space" />
          {isUsual && (
            <button className="quiet" onClick={() => go({ ...place, tell: DEFAULTS })}>
              Edit for every move
            </button>
          )}
        </Field>
      )}
      {variants.length > 0 && (
        <Field label="Version">
          <VersionTabs versions={versions.value} place={place} />
          <span className="space" />
          {variants[index] && <DeleteButton key={index} label="Delete version" onClick={removeVersion} />}
        </Field>
      )}
      {variants[index] && (
        <Field label="Shown">
          <ConditionFields when={inside(versions, (draft) => draft.variants[index]!.when)} story={story} />
        </Field>
      )}
      <Field label="Roll">
        <Select
          label="Roll"
          value={roll ? 'roll' : 'always'}
          options={[
            { value: 'roll', label: 'needs' },
            { value: 'always', label: 'always works' },
          ]}
          onChange={setRoll}
        />
        {roll && (
          <>
            <NumberField
              label="Roll needed"
              min={LOWEST_NEEDED}
              max={DICE_SIDES}
              value={roll.needs}
              onChange={setter(
                inside(answer, (draft) => draft.roll!),
                'needs',
              )}
            />
            or more
          </>
        )}
        <span className="space" />
        <Select
          label="How often"
          value={isOnce ? 'once' : 'often'}
          options={[
            { value: 'often', label: 'every round' },
            { value: 'once', label: 'once per fight' },
          ]}
          onChange={(value) =>
            answer.edit((draft) => void (value === 'once' ? (draft.once = `${place.tell} ${slot} ${index}`) : delete draft.once))
          }
        />
        <button onClick={addAnswerVersion}>Add version</button>
      </Field>
      <StrikeFields label={roll ? `Works ${chance(roll.needs)}%` : 'Works'} strike={inside(answer, (draft): Strike => draft.success)} />
      {roll && (
        <StrikeFields
          isFailure
          label={`Fails ${100 - chance(roll.needs)}%`}
          strike={inside(answer, (draft): Strike => draft.roll!.failure)}
        />
      )}
    </>
  );
};

const StrikeFields = ({ label, strike, isFailure = false }: { label: string; strike: Part<Strike>; isFailure?: boolean }) => {
  const { story } = useStore();
  const { deals = 0, takes = 0, staggers, ends } = strike.value;
  const effects = { effects: strike as Part<Effects>, story, full: true };
  const setThen = (next: string) =>
    strike.edit((draft) => {
      delete draft.staggers;
      delete draft.ends;
      if (next === 'staggers') draft.staggers = true;
      if (next === 'win' || next === 'leave') draft.ends = next;
    });
  return (
    <div className="outcome" onFocus={() => setState({ failed: isFailure, output: 'kick' })}>
      <Field label={label}>
        deals
        <NumberField label="Damage dealt" value={deals} onChange={amountSetter(strike, 'deals', `deals ${label}`)} />
        takes
        <Select
          label="Damage taken"
          value={String(takes)}
          options={TAKES}
          onChange={(value) => amountSetter(strike, 'takes', '')(Number(value))}
        />
        then
        <Select label="What happens next" value={ends ?? (staggers ? 'staggers' : '')} options={THEN} onChange={setThen} />
        <span className="space" />
        <AddEffect {...effects} />
      </Field>
      <EffectRows {...effects} />
    </div>
  );
};
