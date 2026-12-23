import { useState, type ReactNode } from 'react';
import { namedVariables } from '../server/checks.ts';
import type { Effects, StoryData } from '../server/story.ts';
import { plural } from '../server/text.ts';
import {
  ActionSelect,
  askVariable,
  Field,
  itemOptions,
  NumberField,
  Picker,
  RemoveButton,
  sceneOptions,
  Select,
  TextField,
  VariablePicker,
  type Option,
} from './controls.tsx';
import { firstScene } from './preview.ts';
import { inside, setter, unsetter, type Part } from './store.ts';

const GIVE = 1;
const TAKE = 0;

type EffectProps = { effects: Part<Effects>; story: StoryData; full?: boolean };

export const EffectFields = ({ children, ...props }: EffectProps & { children?: ReactNode }) => (
  <>
    <EffectRows {...props} />
    <div className="line">
      <AddEffect {...props} />
      {children}
    </div>
  </>
);

export const EffectRows = ({ effects, story, full = false }: EffectProps) => {
  const { set = {}, memory, years, goTo } = effects.value;
  const names = Object.keys(set);
  const replace = (old: string, name: string, value: number) =>
    effects.edit((draft) => {
      draft.set = Object.fromEntries(Object.entries(draft.set ?? {}).map(([key, number]) => (key === old ? [name, value] : [key, number])));
    });
  const remove = (name: string) =>
    effects.edit((draft) => {
      delete draft.set![name];
      if (Object.keys(draft.set!).length === 0) delete draft.set;
    });

  return (
    <>
      {names.map((name, index) => {
        const value = set[name]!;
        const removeButton = <RemoveButton onClick={() => remove(name)} />;
        if (story.items[name] !== undefined) {
          return (
            <Field label="Item" key={index}>
              <Select
                label="Give or take"
                value={value > 0 ? 'give' : 'take'}
                options={[
                  { value: 'give', label: 'gives' },
                  { value: 'take', label: 'takes away' },
                ]}
                onChange={(kind) => replace(name, name, kind === 'give' ? GIVE : TAKE)}
              />
              <Picker
                label="Item"
                title="Which item?"
                value={name}
                options={itemOptions(story)}
                onPick={(item) => !names.includes(item) && replace(name, item, value)}
              />
              {removeButton}
            </Field>
          );
        }
        return (
          <Field label="Changes" key={index}>
            <VariablePicker value={name} story={story} isEffect onPick={(next) => !names.includes(next) && replace(name, next, value)} />
            to
            <ValueFields
              key={name}
              value={value}
              onChange={setter(
                inside(effects, (draft) => draft.set!),
                name,
                `set ${name}`,
              )}
            />
            {removeButton}
          </Field>
        );
      })}
      {full && years !== undefined && (
        <Field label="Costs">
          <NumberField label="Years" value={years} onChange={setter(effects, 'years')} />
          {plural(years, 'year')}
          <RemoveButton onClick={unsetter(effects, 'years')} />
        </Field>
      )}
      {full && goTo !== undefined && (
        <Field label="Goes to">
          <Picker
            label="Scene"
            title="Go to which scene?"
            value={goTo}
            options={sceneOptions(story)}
            onPick={setter(effects, 'goTo', '')}
          />
          <RemoveButton onClick={unsetter(effects, 'goTo')} />
        </Field>
      )}
      {memory !== undefined && (
        <Field label="Memory">
          <TextField label="Memory" value={memory} placeholder="You met Nell." onChange={setter(effects, 'memory')} />
          <RemoveButton onClick={unsetter(effects, 'memory')} />
        </Field>
      )}
    </>
  );
};

const ValueFields = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => {
  const [wantsNumber, setWantsNumber] = useState(value > 1);
  const kind = wantsNumber || value > 1 ? 'number' : value === 1 ? 'yes' : 'no';
  const pick = (next: string) => {
    setWantsNumber(next === 'number');
    if (next !== 'number') onChange(next === 'yes' ? 1 : 0);
  };
  return (
    <>
      <Select
        label="Value"
        value={kind}
        options={[
          { value: 'yes', label: 'yes' },
          { value: 'no', label: 'no' },
          { value: 'number', label: 'the number' },
        ]}
        onChange={pick}
      />
      {kind === 'number' && <NumberField label="Number" value={value} onChange={onChange} />}
    </>
  );
};

export const AddEffect = ({ effects, story, full = false }: EffectProps) => {
  const { set = {}, memory, years, goTo } = effects.value;
  const item = Object.keys(story.items).find((id) => set[id] === undefined);
  const options: Option[] = [
    ...(item
      ? [
          { value: 'give', label: 'Give an item' },
          { value: 'take', label: 'Take an item' },
        ]
      : []),
    { value: 'set', label: 'Change a variable' },
    ...(memory === undefined ? [{ value: 'memory', label: 'Remember something' }] : []),
    ...(full && years === undefined ? [{ value: 'years', label: 'Cost years' }] : []),
    ...(full && goTo === undefined ? [{ value: 'goTo', label: 'Go to a scene' }] : []),
  ];
  const add = async (kind: string) => {
    const known = namedVariables(story).find((name) => set[name] === undefined);
    const variable = kind === 'set' ? (known ?? (await askVariable(story))) : item!;
    effects.edit((draft) => {
      if (kind === 'memory') draft.memory = '';
      else if (kind === 'years') draft.years = 1;
      else if (kind === 'goTo') draft.goTo = firstScene(story);
      else draft.set = { ...draft.set, [variable]: kind === 'take' ? TAKE : GIVE };
    });
  };
  return <ActionSelect label="Add effect" options={options} onPick={(kind) => void add(kind)} />;
};
