import { Fragment, type ReactNode } from 'react';
import { DICE_SIDES, type Conditions, type StartingPlace, type StoryData, type Versions } from '../server/story.ts';
import {
  ConditionFields,
  conditionText,
  DeleteButton,
  Field,
  NumberField,
  Page,
  Picker,
  RemoveButton,
  sceneOptions,
  TextField,
} from './controls.tsx';
import { newId } from './new.ts';
import { amountSetter, ask, edit, go, inside, moveUp, part, setter, unsetter, useStore, type Part } from './store.ts';

const usedIn = (story: StoryData, id: string) => {
  const uses = (value: unknown) => JSON.stringify(value).includes(`"${id}":`);
  return [...Object.values(story.scenes), ...Object.values(story.enemies)]
    .filter(uses)
    .map(({ name }) => name)
    .join(', ');
};

export const Items = () => {
  const { story } = useStore();
  const add = async () => {
    const name = await ask('Name of the new item', 'Add item');
    edit((draft) => void (draft.items[newId(draft, name)] = name));
  };
  const items = part(story, (draft) => draft.items);
  const entries = Object.entries(items.value);
  return (
    <Page title="Items" action={<button onClick={() => void add()}>Add item</button>}>
      {entries.length === 0 && <p className="note padded">No items yet.</p>}
      {entries.map(([id, name]) => (
        <div className="entry line" key={id}>
          <TextField label="Item name" value={name} onChange={setter(items, id, `item ${id}`)} />
          <span className="note">{usedIn(story, id) || 'Not used'}</span>
          <DeleteButton label="Delete" onClick={unsetter(items, id)} />
        </div>
      ))}
    </Page>
  );
};

type EntryProps = {
  number?: number;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  heading: string;
  summary: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
};

const Entry = ({ number, isOpen, onOpen, onClose, heading, summary, actions, children }: EntryProps) => (
  <div
    className="version"
    data-selected={isOpen || undefined}
    data-numbered={number !== undefined || undefined}
    onClick={isOpen ? undefined : onOpen}
  >
    {number !== undefined && <i>{number}</i>}
    <div className="entry-body">
      {isOpen ? (
        <>
          {children}
          <div className="line">
            <button onClick={onClose}>Done</button>
            <span className="space" />
            {actions}
          </div>
        </>
      ) : (
        <>
          <button className="plain">{heading}</button>
          {summary}
        </>
      )}
    </div>
  </div>
);

export const Heirlooms = ({ open }: { open?: string }) => {
  const { story } = useStore();
  const setOpen = (heirloom?: string) => go({ page: 'heirlooms', heirloom });
  const add = async () => {
    const name = await ask('Name of the new heirloom', 'Add heirloom');
    const id = newId(story, name);
    edit((draft) => void draft.heirlooms.push({ id, name, when: {}, passedOn: '', health: 3 }));
    setOpen(id);
  };
  return (
    <Page title="Heirlooms" action={<button onClick={() => void add()}>Add heirloom</button>}>
      {story.heirlooms.length === 0 && <p className="note padded">No heirlooms yet.</p>}
      {story.heirlooms.map(({ id }, index) => {
        const heirloom = part(story, (draft) => draft.heirlooms[index]!);
        const { name, health = 0, roll = 0, when } = heirloom.value;
        const bonuses =
          [health > 0 && `+${health} health`, roll > 0 && `+${roll} to every roll`].filter(Boolean).join(' and ') || 'No bonus';
        const receiver = Object.keys(when).length === 0 ? 'for any family' : conditionText(when, story).replace(/^If/, 'if');
        return (
          <Entry
            key={id}
            isOpen={open === id}
            onOpen={() => setOpen(id)}
            onClose={() => setOpen()}
            heading={name}
            summary={
              <p>
                {bonuses}, {receiver}
              </p>
            }
            actions={
              <DeleteButton
                label="Delete heirloom"
                onClick={() => {
                  edit((draft) => void draft.heirlooms.splice(index, 1));
                  setOpen();
                }}
              />
            }
          >
            <Field label="Name">
              <TextField label="Heirloom name" value={name} onChange={setter(heirloom, 'name', `name ${id}`)} />
            </Field>
            <Field label="Adds health">
              <NumberField label="Health" value={health} onChange={amountSetter(heirloom, 'health', `health ${id}`)} />
              and rolls
              <NumberField label="Roll bonus" value={roll} max={DICE_SIDES - 1} onChange={amountSetter(heirloom, 'roll', `roll ${id}`)} />
            </Field>
            <Field label="Given">
              <ConditionFields when={inside(heirloom, (draft) => draft.when)} story={story} />
            </Field>
          </Entry>
        );
      })}
    </Page>
  );
};

const PlaceFields = ({ places }: { places: Part<StartingPlace[]> }) => {
  const { story } = useStore();
  const scenes = sceneOptions(story);
  return (
    <Field label="Starts in">
      {places.value.map(({ scene }, index) => (
        <Fragment key={index}>
          {index > 0 && 'or'}
          <Picker
            label="Scene"
            title="Where does the heir start?"
            value={scene}
            options={scenes}
            onPick={setter(
              inside(places, (draft) => draft[index]!),
              'scene',
              '',
            )}
          />
          {places.value.length > 1 && (
            <RemoveButton label="Remove place" onClick={() => places.edit((draft) => void draft.splice(index, 1))} />
          )}
        </Fragment>
      ))}
      <button
        className="quiet"
        onClick={() => places.edit((draft) => void draft.push({ scene: scenes[0]!.value, upbringing: 'grew up nearby' }))}
      >
        Add place
      </button>
    </Field>
  );
};

const PlaceSummary = ({ places }: { places: StartingPlace[] }) => {
  const { story, images } = useStore();
  return (
    <p className="place-summary">
      Starts in
      {places.map(({ scene }, index) => (
        <Fragment key={index}>
          {index > 0 && 'or'}
          <span>
            <img src={images[story.scenes[scene]?.icon ?? '']} alt="" />
            {story.scenes[scene]?.name ?? 'a missing scene'}
          </span>
        </Fragment>
      ))}
    </p>
  );
};

export const Starts = ({ open }: { open?: number | 'title' }) => {
  const { story } = useStore();
  const setOpen = (rule?: number) => go({ page: 'starts', rule });
  const starts = part(story, (draft): Versions<{ places: StartingPlace[] }> => draft.starts);
  const { variants, otherwise } = starts.value;
  const add = () => {
    starts.edit((draft) => void draft.variants.push({ when: { generation: { min: 2 } }, places: structuredClone(otherwise.places) }));
    setOpen(variants.length);
  };
  const moveRuleUp = (index: number) => {
    starts.edit((draft) => moveUp(draft.variants, index));
    setOpen(index - 1);
  };
  const remove = (index: number) => {
    starts.edit((draft) => void draft.variants.splice(index, 1));
    setOpen(undefined);
  };
  const ruleActions = (index: number) => (
    <>
      {index > 0 && (
        <button className="quiet" onClick={() => moveRuleUp(index)}>
          Move up
        </button>
      )}
      <DeleteButton label="Delete rule" onClick={() => remove(index)} />
    </>
  );
  return (
    <Page title="Starting places" action={<button onClick={add}>Add rule</button>}>
      {variants.map(({ when, places }, index) => (
        <Entry
          key={index}
          number={index + 1}
          isOpen={open === index}
          onOpen={() => setOpen(index)}
          onClose={() => setOpen()}
          heading={conditionText(when, story)}
          summary={<PlaceSummary places={places} />}
          actions={ruleActions(index)}
        >
          <Field label="Used">
            <ConditionFields when={inside(starts, (draft): Conditions => draft.variants[index]!.when)} story={story} />
          </Field>
          <PlaceFields places={inside(starts, (draft) => draft.variants[index]!.places)} />
        </Entry>
      ))}
      <Entry
        number={variants.length + 1}
        isOpen={open === variants.length}
        onOpen={() => setOpen(variants.length)}
        onClose={() => setOpen()}
        heading={variants.length > 0 ? 'Otherwise' : 'Always'}
        summary={<PlaceSummary places={otherwise.places} />}
      >
        <Field label="Used">{variants.length > 0 ? 'otherwise' : 'always'}</Field>
        <PlaceFields places={inside(starts, (draft) => draft.otherwise.places)} />
      </Entry>
      <h2 className="group">New players</h2>
      <div className="version" data-selected={open === 'title' || undefined} onClick={() => go({ page: 'starts', rule: 'title' })}>
        <i />
        <div className="entry-body">
          <button className="plain">Title screen</button>
        </div>
      </div>
    </Page>
  );
};
