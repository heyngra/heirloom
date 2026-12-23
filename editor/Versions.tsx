import type { ScenePlace } from '../server/checks.ts';
import type { ChoiceVersion, Conditions, StoryData } from '../server/story.ts';
import { clampVersion, ConditionFields, conditionText, Page } from './controls.tsx';
import { summarize } from './preview.ts';
import { go, inside, moveUp, part, useStore } from './store.ts';

const destination = (story: StoryData, { fight, goTo }: ChoiceVersion) => {
  if (fight) return `Fight ${story.enemies[fight]?.name ?? 'a missing enemy'}`;
  if (goTo) return `To ${story.scenes[goTo]?.name ?? 'a missing scene'}`;
  return 'Stays here';
};

export const freeCondition = (variants: { when: Conditions }[], names: string[]): Conditions => {
  const name = names.find((name) => !variants.some(({ when }) => name in when)) ?? 'generation';
  return { [name]: { min: name === 'generation' ? variants.length + 2 : 1 } };
};

const choicePart = ({ scene, row }: ScenePlace, story: StoryData) => part(story, (draft) => draft.scenes[scene]!.choices[row - 1]!);

export const addVersion = (place: ScenePlace, story: StoryData) => {
  const choice = choicePart(place, story);
  const { id, variants, otherwise } = choice.value;
  choice.edit(
    (draft) =>
      void draft.variants.push({ ...structuredClone(otherwise), when: freeCondition(variants, [id, ...Object.keys(story.items)]) }),
  );
  go({ ...place, version: variants.length }, { comparing: true });
};

export const Versions = ({ place }: { place: ScenePlace }) => {
  const { story } = useStore();
  const choice = choicePart(place, story);
  const { id, variants, otherwise } = choice.value;
  const selected = clampVersion(choice.value, place.version);
  const select = (version: number) => go({ ...place, version });

  const swap = (index: number) => {
    choice.edit((draft) => moveUp(draft.variants, index));
    select(index - 1);
  };
  const remove = (index: number) => {
    choice.edit((draft) => void draft.variants.splice(index, 1));
    select(index);
  };

  const summary = (version: ChoiceVersion) => (
    <div className="version-text">
      <b>{version.title}</b>
      <span>{version.detail}</span>
      <p>{summarize(version.result)}</p>
    </div>
  );

  return (
    <Page
      title={otherwise.title}
      action={
        <button title="Shortcut: V" onClick={() => addVersion(place, story)}>
          Add version
        </button>
      }
    >
      {variants.map((version, index) => (
        <div
          className="version"
          key={index}
          data-selected={index === selected || undefined}
          onClick={() => index !== selected && select(index)}
        >
          <i>{index + 1}</i>
          {index === selected ? (
            <ConditionFields when={inside(choice, (draft) => draft.variants[index]!.when)} story={story} own={id} />
          ) : (
            <div className="line">
              <button className="plain">{conditionText(version.when, story, id)}</button>
            </div>
          )}
          <span className="note">{destination(story, version)}</span>
          {summary(version)}
          {index === selected && (
            <div className="line actions">
              {index > 0 && (
                <button className="quiet" onClick={() => swap(index)}>
                  Move up
                </button>
              )}
              <button className="quiet" onClick={() => remove(index)}>
                Delete version
              </button>
            </div>
          )}
        </div>
      ))}
      <div className="version" data-selected={selected === variants.length || undefined} onClick={() => select(variants.length)}>
        <i>{variants.length + 1}</i>
        <div className="line">
          <button className="plain">{variants.length > 0 ? 'Otherwise' : 'Always'}</button>
        </div>
        <span className="note">{destination(story, otherwise)}</span>
        {summary(otherwise)}
      </div>
    </Page>
  );
};
