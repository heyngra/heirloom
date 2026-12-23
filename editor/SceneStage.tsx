import { Fragment, type ReactNode } from 'react';
import { allVersions, type ScenePlace } from '../server/checks.ts';
import { CHOICE_ROWS, type ChoiceRow } from '../server/rows.ts';
import {
  currentScene,
  currentVersion,
  LIFESPAN,
  pick,
  type ChoiceVersion,
  type Effects,
  type StoryData,
  type Versions,
} from '../server/story.ts';
import { plural } from '../server/text.ts';
import { choiceView, outcomeText, storyView } from '../server/views.ts';
import {
  clampVersion,
  ConditionFields,
  conditionText,
  DeleteButton,
  Field,
  NumberField,
  Picker,
  sceneOptions,
  versionPart,
} from './controls.tsx';
import { EffectFields } from './effects.tsx';
import { EDITED, KickScreen, ProseEditor, Tooltip, TooltipEditor } from './minecraft.tsx';
import { addEnemy, addScene } from './new.ts';
import { enemyIcon, heroWhoSees } from './preview.ts';
import { iconPicker, Lower, PictureField, Rows, text, tooLong, VersionTabs, withScene, type RowTexts } from './stage-parts.tsx';
import {
  amountSetter,
  edit,
  go,
  goToMap,
  inside,
  moveUp,
  part,
  useGameStory,
  useStore,
  type Creatable,
  type Part,
  type PickOption,
} from './store.ts';
import { addVersion } from './Versions.tsx';

export const SceneStage = ({ place }: { place: ScenePlace }) => {
  const { story, output } = useStore();
  const game = useGameStory();
  const { scene: id, row } = place;
  const scene = part(story, (draft) => draft.scenes[id]!);
  const choice = scene.value.choices[row - 1];
  const index = choice ? clampVersion(choice, place.version) : 0;
  const hero = choice ? heroWhoSees(id, choice, index) : heroWhoSees(id, scene.value.choices[0], Infinity);
  const isVisible = !choice || currentVersion<ChoiceVersion>(choice, hero) === allVersions<ChoiceVersion>(choice)[index];

  const shownVersion = (number: number) => {
    const versions = scene.value.choices[number]!;
    return number === row - 1 ? index : allVersions<ChoiceVersion>(versions).indexOf(currentVersion<ChoiceVersion>(versions, hero));
  };
  const version = (number: number) =>
    versionPart<ChoiceVersion>(
      inside(scene, (draft) => draft.choices[number]!),
      shownVersion(number),
    );
  const views = [storyView(game, hero), ...CHOICE_ROWS.map((number) => choiceView(game, hero, number))];
  const texts: RowTexts[] = [
    { title: text(scene, 'Scene name', 'name'), detail: text(scene, 'Second line', 'summary'), onIcon: iconPicker(scene) },
    ...CHOICE_ROWS.map((number) => ({
      title: text(version(number - 1), 'Title', 'title'),
      detail: text(version(number - 1), 'Second line', 'detail'),
      onIcon: iconPicker(version(number - 1), number, scene),
    })),
  ];
  const select = (next: number) =>
    go(
      { page: 'scene', scene: id, row: next, version: next === 0 ? undefined : shownVersion(next - 1) },
      next === 0 ? { comparing: false } : {},
    );

  let strip: ReactNode;
  let result: ReactNode;
  if (!choice) {
    strip = <SceneStrip id={id} scene={scene} />;
    const marked = storyView(withScene(game, id, { description: EDITED }), hero);
    result = <Tooltip view={views[0]!} marked={marked.hover} edited={<TooltipEditor {...text(scene, 'Tooltip', 'description')} />} />;
  } else {
    const selected = version(row - 1);
    strip = (
      <ChoiceStrip
        place={{ ...place, version: index }}
        choice={inside(scene, (draft) => draft.choices[row - 1]!)}
        version={selected}
        isVisible={isVisible}
      />
    );
    const marked = (changes: Partial<ChoiceVersion>) => {
      const choices = scene.value.choices.with(row - 1, {
        id: choice.id,
        variants: [],
        otherwise: { ...selected.value, ...changes },
      }) as typeof scene.value.choices;
      return withScene(game, id, { choices });
    };
    if (output === 'tooltip') {
      const hover = choiceView(marked({ hover: EDITED }), hero, row as ChoiceRow).hover;
      result = (
        <Tooltip
          view={views[row]!}
          marked={hover}
          edited={<TooltipEditor {...text(selected, 'Tooltip', 'hover')} fallback={selected.value.detail} />}
        />
      );
    } else {
      const player = structuredClone(hero);
      const outcome = pick(marked({ result: EDITED }), player, currentScene(marked({ result: EDITED }), player).choices[row - 1]!);
      result = <KickScreen text={outcomeText(player, outcome)} edited={<ProseEditor {...text(selected, 'Kick screen', 'result')} />} />;
    }
  }

  return (
    <section className="stage">
      <Rows views={views} texts={texts} selected={row} onSelect={select} />
      <Lower settings={strip} only={choice ? undefined : 'Tooltip'} warning={tooLong(texts[row]!, views[row]!)}>
        <Fragment key={`${id} ${row} ${index} ${output}`}>{result}</Fragment>
      </Lower>
    </section>
  );
};

const SceneStrip = ({ id, scene }: { id: string; scene: Part<StoryData['scenes'][string]> }) => {
  const { story } = useStore();
  const rules = allVersions<{ places: { scene: string }[]; when?: Parameters<typeof conditionText>[0] }>(story.starts).filter(
    ({ places }) => places.some((place) => place.scene === id),
  );
  const starts = rules.map(({ when }) => (when ? conditionText(when, story) : 'Otherwise'));
  const remove = () => {
    edit((draft) => {
      delete draft.scenes[id];
      delete draft.layout[id];
    });
    goToMap();
  };
  return (
    <>
      <PictureField target={scene}>
        <DeleteButton key={id} label="Delete scene" disabled={Object.keys(story.scenes).length === 1} onClick={remove} />
      </PictureField>
      <Field label="Starts here">
        <div className="starts">{starts.length > 0 ? starts.map((start, index) => <p key={index}>{start}</p>) : 'Never'}</div>
        <span className="space" />
        <button className="quiet" onClick={() => go({ page: 'starts' })}>
          Change
        </button>
      </Field>
    </>
  );
};

const destinationOptions = (story: StoryData): PickOption[] => {
  const enemies = Object.entries(story.enemies);
  return [
    { value: '', label: 'stay here', name: 'Stay here', group: 'Nothing changes' },
    ...sceneOptions(story).map((scene) => ({ ...scene, value: `scene:${scene.value}`, label: `go to ${scene.label}`, name: scene.label })),
    ...enemies.map(([id, enemy]) => ({
      value: `fight:${id}`,
      label: `fight ${enemy.name}`,
      name: enemy.name,
      group: 'Fights',
      about: enemy.description,
      icon: enemyIcon(enemy),
    })),
  ];
};

type ChoiceStripProps = {
  place: ScenePlace;
  choice: Part<Versions<ChoiceVersion> & { id: string }>;
  version: Part<ChoiceVersion>;
  isVisible: boolean;
};

const ChoiceStrip = ({ place, choice, version, isVisible }: ChoiceStripProps) => {
  const { story, comparing } = useStore();
  const { variants } = choice.value;
  const { fight, goTo, years = 0, icon } = version.value;
  const index = place.version!;

  const setDestination = (change: (destination: ChoiceVersion, draft: StoryData) => void) =>
    edit((draft) => {
      const target = draft.scenes[place.scene]!.choices[place.row - 1]!;
      const destination = target.variants[index] ?? target.otherwise;
      delete destination.goTo;
      delete destination.fight;
      change(destination, draft);
    });
  const pickDestination = (value: string) =>
    setDestination((destination) => {
      const [kind, id] = value.split(':');
      if (kind === 'scene') destination.goTo = id;
      if (kind === 'fight') destination.fight = id;
    });
  const creatable: Creatable[] = [
    {
      label: 'New scene',
      onCreate: (name) => setDestination((destination, draft) => void (destination.goTo = addScene(draft, name, icon, place.scene))),
    },
    {
      label: 'New enemy',
      onCreate: (name) => setDestination((destination, draft) => void (destination.fight = addEnemy(draft, name, icon, place.scene))),
    },
  ];
  const move = (row: number) => {
    edit((draft) => {
      moveUp(draft.scenes[place.scene]!.choices, Math.max(row, place.row) - 1);
    });
    go({ ...place, row });
  };

  return (
    <>
      {!comparing && variants.length > 0 && (
        <Field label="Version">
          <VersionTabs versions={choice.value} place={place} />
          <button className="quiet" onClick={() => go(place, { comparing: true })}>
            Compare versions
          </button>
        </Field>
      )}
      {!comparing && variants[index] && (
        <Field label="Shown">
          <ConditionFields when={inside(choice, (draft) => draft.variants[index]!.when)} story={story} own={choice.value.id} />
        </Field>
      )}
      {!isVisible && <div className="line warning">Never shown. An earlier version always matches.</div>}
      <Field label="Then">
        <Picker
          label="What happens next"
          title="What happens next?"
          value={fight ? `fight:${fight}` : goTo ? `scene:${goTo}` : ''}
          options={destinationOptions(story)}
          creatable={creatable}
          onPick={pickDestination}
        />
        costs
        <NumberField label="Years" value={years} max={LIFESPAN} onChange={amountSetter(version, 'years')} />
        {plural(years, 'year')}
      </Field>
      <EffectFields effects={version as Part<Effects>} story={story}>
        {!comparing && <button onClick={() => addVersion(place, story)}>Add version</button>}
        <span className="space" />
        {place.row > 1 && (
          <button className="quiet" onClick={() => move(place.row - 1)}>
            Move up
          </button>
        )}
        {place.row < CHOICE_ROWS.length && (
          <button className="quiet" onClick={() => move(place.row + 1)}>
            Move down
          </button>
        )}
      </EffectFields>
    </>
  );
};
