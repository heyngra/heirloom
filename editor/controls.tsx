import { useEffect, useRef, useState, type ReactNode } from 'react';
import { allVersions, namedVariables, variablesIn } from '../server/checks.ts';
import type { Conditions, StoryData, Versions } from '../server/story.ts';
import { countOf } from '../server/text.ts';
import { newId } from './new.ts';
import { ask, goToMap, inside, openDialog, unsetter, useGameStory, type Creatable, type Part, type PickOption } from './store.ts';

export const NumberField = ({
  value,
  min = 0,
  max = 9999,
  label,
  onChange,
}: {
  value: number;
  min?: number;
  max?: number;
  label: string;
  onChange: (value: number) => void;
}) => {
  const [typed, setTyped] = useState<string>();
  return (
    <input
      className="number"
      type="number"
      aria-label={label}
      min={min}
      max={max}
      value={typed ?? value}
      onChange={(event) => {
        setTyped(event.target.value);
        const number = Math.round(event.target.valueAsNumber);
        if (number >= min && number <= max) onChange(number);
      }}
      onBlur={() => setTyped(undefined)}
    />
  );
};

export const TextField = ({
  value,
  label,
  onChange,
  placeholder,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) => (
  <input
    className="text"
    aria-label={label}
    placeholder={placeholder}
    spellCheck={false}
    value={value}
    onChange={(event) => onChange(event.target.value)}
  />
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="field">
    <span>{label}</span>
    <div className="line">{children}</div>
  </div>
);

export const RemoveButton = ({ label = 'Remove', onClick }: { label?: string; onClick: () => void }) => (
  <button className="quiet remove" title={label} aria-label={label} onClick={onClick}>
    ×
  </button>
);

export const DeleteButton = ({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) => {
  const [isSure, setIsSure] = useState(false);
  return (
    <button
      className="quiet delete"
      disabled={disabled}
      data-sure={isSure || undefined}
      onBlur={() => setIsSure(false)}
      onClick={() => (isSure ? onClick() : setIsSure(true))}
    >
      {isSure ? 'Really delete?' : label}
    </button>
  );
};

export const BackToMap = () => (
  <button className="quiet back" onClick={goToMap}>
    ← Map
  </button>
);

export const Page = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <main className="middle">
    <div className="heading">
      <BackToMap />
      <b>{title}</b>
      <span className="space" />
      {action}
    </div>
    <div className="scroll">{children}</div>
  </main>
);

export const RailButton = ({ icon, name, pressed, onClick }: { icon: string; name: string; pressed: boolean; onClick: () => void }) => {
  const { images } = useGameStory();
  return (
    <button aria-pressed={pressed} onClick={onClick}>
      <img src={images[icon]} alt="" />
      <span>{name}</span>
    </button>
  );
};

export type Option = { value: string; label: string };

export const Select = ({
  value,
  options,
  label,
  onChange,
}: {
  value: string;
  options: Option[];
  label: string;
  onChange: (value: string) => void;
}) => (
  <select className="select" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
);

type PickerProps = {
  value: string;
  label: string;
  title: string;
  options: PickOption[];
  creatable?: Creatable[];
  onPick: (value: string) => void;
};

export const Picker = ({ value, label, title, options, creatable = [], onPick }: PickerProps) => {
  const current = options.find((option) => option.value === value);
  return (
    <button className="select" aria-label={label} onClick={() => openDialog({ kind: 'pick', title, value, options, creatable, onPick })}>
      {current?.label ?? `missing: ${value.split(':').at(-1)}`}
    </button>
  );
};

export const sceneOptions = (story: StoryData): PickOption[] =>
  Object.entries(story.scenes).map(([value, { name, summary, icon }]) => ({ value, label: name, group: 'Scenes', about: summary, icon }));

export const ActionSelect = ({ label, options, onPick }: { label: string; options: Option[]; onPick: (value: string) => void }) => (
  <select className="action" aria-label={label} value="" onChange={(event) => onPick(event.target.value)}>
    <option value="" hidden>
      {label}
    </option>
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
);

export const Segments = <T extends string | number>({
  value,
  items,
  onPick,
}: {
  value: T;
  items: [T, string][];
  onPick: (value: T) => void;
}) => (
  <span className="segments">
    {items.map(([item, label]) => (
      <button key={item} aria-pressed={item === value} onClick={() => onPick(item)}>
        {label}
      </button>
    ))}
  </span>
);

export const FileButton = ({ label, accept, onPick }: { label: string; accept: string; onPick: (file: File) => void }) => (
  <label className="button">
    {label}
    <input
      type="file"
      accept={accept}
      onChange={({ target }) => {
        const file = target.files?.[0];
        target.value = '';
        if (file) onPick(file);
      }}
    />
  </label>
);

export const Modal = ({
  title,
  children,
  className,
  onClose,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
  onClose: () => void;
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current?.showModal();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={className}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => event.target === dialog.current && onClose()}
    >
      {title && <h2>{title}</h2>}
      {children}
      <RemoveButton label="Close" onClick={onClose} />
    </dialog>
  );
};

export const choiceTitles = (story: StoryData): Record<string, string> => {
  const choices = Object.values(story.scenes).flatMap((scene) => scene.choices);
  return Object.fromEntries(choices.map(({ id, otherwise }) => [id, otherwise.title]));
};

export const variableName = (id: string) => id.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();

const usesOf = (story: StoryData): ((variable: string) => string) => {
  const parts = [
    ...[...Object.values(story.scenes), ...Object.values(story.enemies)].map((part) => ({ name: part.name, part: part as unknown })),
    { name: 'Heirlooms', part: story.heirlooms },
    { name: 'Starting places', part: story.starts },
  ].map(({ name, part }) => ({ name, changes: variablesIn(part, 'set'), checks: variablesIn(part, 'when') }));
  return (variable) => {
    const changed = parts.filter(({ changes }) => changes.has(variable)).map(({ name }) => name);
    const checked = parts.filter(({ checks }) => checks.has(variable)).map(({ name }) => name);
    const sentences = [
      changed.length > 0 && `Changed in ${changed.join(', ')}.`,
      checked.length > 0 && `Checked in ${checked.join(', ')}.`,
    ];
    return sentences.filter(Boolean).join(' ') || 'Not used yet.';
  };
};

export const itemOptions = (story: StoryData): PickOption[] => {
  const uses = usesOf(story);
  return Object.entries(story.items).map(([value, label]) => ({ value, label, group: 'Items', about: uses(value) }));
};

const choiceOptions = (story: StoryData, own?: string): PickOption[] => {
  const choices = Object.values(story.scenes).flatMap(({ name, choices }) =>
    choices.map(({ id, otherwise }) => ({ id, otherwise, from: name })),
  );
  return choices
    .filter(({ id }) => id !== own)
    .map(({ id, otherwise, from }) => ({
      value: id,
      label: otherwise.title,
      group: 'How often a choice was picked',
      from,
      about: otherwise.detail,
      icon: otherwise.icon,
    }));
};

type VariablePickerProps = { value: string; story: StoryData; own?: string; isEffect?: boolean; onPick: (name: string) => void };

export const VariablePicker = ({ value, story, own, isEffect = false, onPick }: VariablePickerProps) => {
  const uses = usesOf(story);
  const special: PickOption[] = [
    ...(own
      ? [{ value: own, label: 'this choice', name: 'This choice', group: 'This hero', about: 'How often this choice was picked.' }]
      : []),
    {
      value: 'generation',
      label: 'generation',
      name: 'Generation',
      group: 'This hero',
      about: '1 for the first hero, and one more for every heir.',
    },
  ];
  const options = [
    ...(isEffect ? [] : [...special, ...itemOptions(story)]),
    ...namedVariables(story).map((name) => ({ value: name, label: variableName(name), group: 'Variables', about: uses(name) })),
    ...choiceOptions(story, own).filter((choice) => !isEffect || choice.value === value),
  ];
  return (
    <Picker
      label="Variable"
      title={isEffect ? 'What should change?' : 'What should be checked?'}
      value={value}
      options={options}
      creatable={[{ label: 'New variable', onCreate: (name) => onPick(newId(story, name)) }]}
      onPick={onPick}
    />
  );
};

export const askVariable = async (story: StoryData) => newId(story, await ask('Name of the new variable', 'Add variable'));

type Limits = Conditions[string];
type Subject = 'item' | 'choice' | 'number' | 'variable';
type Comparison = 'yes' | 'no' | 'min' | 'max' | 'exact' | 'range';

const YES: Limits = { min: 1 };
const NO: Limits = { max: 0 };

const NUMBERS: [Comparison, string][] = [
  ['min', 'at least'],
  ['max', 'at most'],
  ['exact', 'exactly'],
  ['range', 'between'],
];

const COMPARISONS: Record<Subject, [Comparison, string][]> = {
  item: [
    ['yes', 'is carried'],
    ['no', 'is not carried'],
  ],
  choice: [
    ['yes', 'was picked'],
    ['no', 'was never picked'],
    ['min', 'was picked at least'],
    ['max', 'was picked at most'],
    ['exact', 'was picked exactly'],
    ['range', 'was picked between'],
  ],
  number: NUMBERS.map(([kind, label]) => [kind, `is ${label}`]),
  variable: [['yes', 'is yes'], ['no', 'is no'], ...NUMBERS.map(([kind, label]): [Comparison, string] => [kind, `is ${label}`])],
};

const subjectOf = (name: string, story: StoryData, titles: Record<string, string>): Subject => {
  if (story.items[name] !== undefined) return 'item';
  if (titles[name] !== undefined) return 'choice';
  return name === 'generation' ? 'number' : 'variable';
};

const comparisonOf = ({ min, max }: Limits, subject: Subject): Comparison => {
  if (subject !== 'number' && min === 1 && max === undefined) return 'yes';
  if (subject !== 'number' && min === undefined && max === 0) return 'no';
  if (max === undefined) return 'min';
  if (min === undefined) return 'max';
  return min === max ? 'exact' : 'range';
};

const describe = (name: string, limits: Limits, story: StoryData, titles: Record<string, string>, own?: string) => {
  const subject = subjectOf(name, story, titles);
  const comparison = comparisonOf(limits, subject);
  const title = titles[name];
  const who = name === own ? 'this choice' : title !== undefined ? `"${title}"` : (story.items[name] ?? variableName(name));
  const kinds = subject === 'item' ? COMPARISONS.variable : COMPARISONS[subject];
  const verb = (COMPARISONS[subject].find(([kind]) => kind === comparison) ?? kinds.find(([kind]) => kind === comparison))![1];
  if (comparison === 'yes' || comparison === 'no') return `${who} ${verb}`;
  const { min, max } = limits;
  const number = comparison === 'range' ? `${min} and ${max}` : String(min ?? max);
  if (subject !== 'choice') return `${who} ${verb} ${number}`;
  return `${who} ${verb} ${comparison === 'range' ? `${number} times` : countOf(min ?? max ?? 0, 'time')}`;
};

export const conditionText = (when: Conditions, story: StoryData, own?: string) => {
  const titles = choiceTitles(story);
  const parts = Object.entries(when).map(([name, limits]) => describe(name, limits, story, titles, own));
  return parts.length > 0 ? `If ${parts.join(' and ')}` : 'Always';
};

const ConditionLimits = ({ limits, subject }: { limits: Part<Limits>; subject: Subject }) => {
  const [wantsNumber, setWantsNumber] = useState(false);
  const { min, max } = limits.value;
  const found = comparisonOf(limits.value, subject);
  const comparison = wantsNumber && found === 'yes' ? 'min' : wantsNumber && found === 'no' ? 'max' : found;
  const isKnown = COMPARISONS[subject].some(([kind]) => kind === comparison);
  const options = isKnown
    ? COMPARISONS[subject]
    : [...COMPARISONS[subject], ...NUMBERS.map(([kind, label]): [Comparison, string] => [kind, `is ${label}`])];
  const number = min ?? max ?? 0;

  const setLimits = (next: Limits, group?: string) =>
    limits.edit((draft) => {
      delete draft.min;
      delete draft.max;
      Object.assign(draft, next);
    }, group);
  const compare = (kind: Comparison) => {
    setWantsNumber(kind !== 'yes' && kind !== 'no');
    setLimits(
      {
        yes: YES,
        no: NO,
        min: { min: number },
        max: { max: number },
        exact: { min: number, max: number },
        range: { min: number, max: number + 1 },
      }[kind],
    );
  };
  const setNumber = (value: number) =>
    setLimits(
      { min: comparison === 'max' ? undefined : value, max: comparison === 'range' ? max : comparison === 'min' ? undefined : value },
      'condition',
    );

  return (
    <>
      <Select
        label="Comparison"
        value={comparison}
        options={options.map(([value, label]) => ({ value, label }))}
        onChange={(kind) => compare(kind as Comparison)}
      />
      {comparison !== 'yes' && comparison !== 'no' && <NumberField label="Number" value={number} onChange={setNumber} />}
      {comparison === 'range' && (
        <>
          and
          <NumberField label="Highest number" value={max!} onChange={(value) => setLimits({ min, max: value }, 'condition highest')} />
        </>
      )}
      {subject === 'choice' && comparison !== 'yes' && comparison !== 'no' && (number === 1 && comparison !== 'range' ? 'time' : 'times')}
    </>
  );
};

export const ConditionFields = ({ when, story, own }: { when: Part<Conditions>; story: StoryData; own?: string }) => {
  const names = Object.keys(when.value);
  const titles = choiceTitles(story);
  const replace = (index: number, name: string) =>
    when.edit((draft) => {
      const entries = Object.entries(draft).map(([key, value], i) => [i === index ? name : key, value] as const);
      for (const key of Object.keys(draft)) delete draft[key];
      Object.assign(draft, Object.fromEntries(entries));
    });
  const add = () => {
    const free = [own, ...Object.keys(story.items), ...namedVariables(story), 'generation'].find(
      (name) => name !== undefined && !names.includes(name),
    );
    if (free !== undefined) when.edit((draft) => void (draft[free] = { ...YES }));
  };

  return (
    <div className="conditions">
      {names.map((name, index) => (
        <div className="line" key={index}>
          <span className="word">{index === 0 ? 'If' : 'and'}</span>
          <VariablePicker value={name} story={story} own={own} onPick={(next) => !names.includes(next) && replace(index, next)} />
          <ConditionLimits key={name} limits={inside(when, (draft) => draft[name]!)} subject={subjectOf(name, story, titles)} />
          <RemoveButton label="Remove condition" onClick={unsetter(when, name)} />
        </div>
      ))}
      <div className="line">
        {names.length === 0 && 'Always'}
        <button className="quiet" onClick={add}>
          Add condition
        </button>
      </div>
    </div>
  );
};

export const versionPart = <T,>(versions: Part<Versions<T>>, index: number): Part<T> => {
  const find = (value: Versions<T>) => value.variants[index] ?? value.otherwise;
  return { value: find(versions.value), edit: (recipe, group) => versions.edit((draft) => recipe(find(draft)), group) };
};

export const clampVersion = <T,>(versions: Versions<T>, index = Infinity) => Math.min(index, allVersions(versions).length - 1);
