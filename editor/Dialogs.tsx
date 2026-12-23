import { Fragment, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { allVersions, DEFAULTS, STAGGERED, type Place, type Problem } from '../server/checks.ts';
import { allTells, ICON_SIZE, NAME_LETTERS, sliceName, SLOTS, type Answer, type StoryData } from '../server/story.ts';
import { ROWS } from '../server/rows.ts';
import { countOf } from '../server/text.ts';
import { api, errorText } from './api.ts';
import { DeleteButton, FileButton, Modal } from './controls.tsx';
import { emptyStory } from './new.ts';
import { readPicture, TALL_HEIGHT, tallPictures } from './pictures.ts';
import { answersOf, summarize } from './preview.ts';
import {
  ask,
  getState,
  go,
  goLive,
  openDialog,
  openStory,
  rename,
  save,
  setState,
  useStore,
  type Creatable,
  type Dialog,
} from './store.ts';

const MOST_RESULTS = 40;
const LETTERS_BEFORE = 30;
const LETTERS_AFTER = 50;

const close = () => setState({ dialog: undefined, message: undefined });

export const Dialogs = ({ problems }: { problems: Problem[] }) => {
  const { dialog } = useStore();
  if (!dialog) return null;
  if (dialog.kind === 'find') return <Find />;
  if (dialog.kind === 'pick') return <Pick {...dialog} />;
  if (dialog.kind === 'problems') return <Problems problems={problems} />;
  if (dialog.kind === 'stories') return <Stories />;
  if (dialog.kind === 'picture') return <PicturePicker {...dialog} />;
  if (dialog.kind === 'ask') return <Ask key={dialog.title} {...dialog} />;
  return <GoLive problems={problems} />;
};

type Found = { title: string; note: string; about?: string; text: string; place: Place };

const versionNote = (name: string, version: number, count: number) =>
  count === 1 ? name : `${name}, ${version === count - 1 ? 'otherwise' : `version ${version + 1}`}`;

const searchable = (story: StoryData) => {
  const scenes = Object.entries(story.scenes).flatMap(([scene, { name, summary, description, choices }]): Found[] => [
    { title: name, note: 'Scene', about: summary, text: `${summary} ${description}`, place: { page: 'scene', scene, row: 0 } },
    ...choices.flatMap((choice, index) =>
      allVersions(choice).map(({ title, detail, hover = '', result, memory = '' }, version, { length }) => ({
        title,
        note: versionNote(name, version, length),
        about: detail,
        text: `${detail} ${hover} ${result} ${memory}`,
        place: { page: 'scene' as const, scene, row: index + 1, version },
      })),
    ),
  ]);
  const enemies = Object.entries(story.enemies).flatMap(([enemy, data]): Found[] => {
    const tells = allTells(data);
    const moves = [{ id: DEFAULTS, text: 'Usual answer' }, { id: STAGGERED, text: data.staggered.text }, ...tells];
    const answers = moves.flatMap(({ id: tell, text: about }) =>
      SLOTS.flatMap((slot) => {
        const versions = answersOf(data, tell)[slot];
        return versions
          ? allVersions<Answer>(versions).map((answer, version, { length }) => ({
              answer,
              about,
              note: versionNote(data.name, version, length),
              place: { page: 'enemy' as const, enemy, tell, slot, version },
            }))
          : [];
      }),
    );
    return [
      {
        title: data.name,
        note: 'Enemy',
        text: `${data.description} ${data.win.result} ${data.death.result}`,
        place: { page: 'enemy', enemy, tell: DEFAULTS, slot: 'avoid' },
      },
      ...tells.map(({ id, text, hit }): Found => ({ title: text, note: data.name, text: hit, place: { page: 'enemy', enemy, tell: id } })),
      ...answers.map(({ answer, about, note, place }) => ({
        title: answer.title,
        note,
        about,
        text: `${answer.detail} ${answer.hover ?? ''} ${answer.success.result} ${answer.roll?.failure.result ?? ''}`,
        place,
      })),
    ];
  });
  const items = Object.values(story.items).map((title): Found => ({ title, note: 'Item', text: '', place: { page: 'items' } }));
  const heirlooms = story.heirlooms.map(({ id, name, passedOn }): Found => ({
    title: name,
    note: 'Heirloom',
    text: passedOn,
    place: { page: 'heirlooms', heirloom: id },
  }));
  return [...scenes, ...enemies, ...items, ...heirlooms];
};

const excerpt = (text: string, query: string) => {
  const at = text.toLowerCase().indexOf(query);
  const end = at + query.length + LETTERS_AFTER;
  if (query === '' || at < 0) return '';
  const start = Math.max(0, at - LETTERS_BEFORE);
  return `${start > 0 ? '...' : ''}${summarize(text.slice(start, end)).replace(end < text.length ? /[ .,]+$/ : '', '')}${end < text.length ? '...' : ''}`;
};

type Row = { title: string; note?: string; text?: string; icon?: string; group?: string; onOpen: () => void };

type SearchDialogProps = {
  title: string;
  placeholder: string;
  start?: number;
  find: (query: string) => Row[];
  onMissing?: (query: string) => void;
  footer?: (query: string, isMissing: boolean) => ReactNode;
};

const SearchDialog = ({ title, placeholder, start = 0, find, onMissing, footer }: SearchDialogProps) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(start);
  const rows = find(query.trim().toLowerCase());
  const { images } = useStore();

  const open = (event: FormEvent) => {
    event.preventDefault();
    if (rows.length === 0 && query.trim()) onMissing?.(query.trim());
    rows[selected]?.onOpen();
  };
  return (
    <Modal title={title} className="find" onClose={close}>
      <form onSubmit={open}>
        <input
          className="text"
          autoFocus
          aria-label={title}
          placeholder={placeholder}
          maxLength={NAME_LETTERS}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            setSelected(Math.max(0, Math.min(rows.length - 1, selected + step)));
          }}
        />
      </form>
      <div className="results">
        {rows.map(({ title, note, text, icon, group, onOpen }, index) => (
          <Fragment key={index}>
            {group && group !== rows[index - 1]?.group && <h3>{group}</h3>}
            <button
              aria-pressed={index === selected}
              ref={(element) => {
                if (index === selected) element?.scrollIntoView({ block: 'nearest' });
              }}
              onClick={onOpen}
            >
              {icon && <img src={images[icon]} alt="" />}
              <span>{title}</span>
              <small>{note}</small>
              {text && <p>{text}</p>}
            </button>
          </Fragment>
        ))}
        {rows.length === 0 && <p className="note padded">Nothing found.</p>}
      </div>
      {footer?.(query.trim(), rows.length === 0)}
    </Modal>
  );
};

const Find = () => {
  const { story } = useStore();
  const all = useMemo(() => searchable(story), [story]);
  const find = (query: string) => {
    const inTitle = all.filter(({ title }) => title.toLowerCase().includes(query));
    const inText = all.filter((found) => !inTitle.includes(found) && found.text.toLowerCase().includes(query));
    return [...inTitle, ...inText]
      .slice(0, MOST_RESULTS)
      .map(({ title, note, about, text, place }) => ({
        title,
        note,
        text: excerpt(text, query) || about,
        onOpen: () => go(place, { comparing: false }),
      }));
  };
  return <SearchDialog title="Find" placeholder="Any text in the story" find={find} />;
};

const Pick = ({ title, value, options, creatable, onPick }: Extract<Dialog, { kind: 'pick' }>) => {
  const find = (query: string) =>
    options
      .filter(({ label, name = label, from = '' }) => `${name} ${from}`.toLowerCase().includes(query))
      .map(({ value: option, label, name = label, group, from, about, icon }) => ({
        title: name,
        note: option === value ? 'Selected' : from,
        text: about,
        icon,
        group,
        onOpen: () => {
          close();
          if (option !== value) onPick(option);
        },
      }));
  const create = async ({ label, onCreate }: Creatable, query: string) => {
    const name = query || (await ask(label, 'Add'));
    close();
    onCreate(name);
  };
  const footer = (query: string, isMissing: boolean) => (
    <div className="line buttons">
      {creatable.map((item, index) => (
        <button
          key={item.label}
          className={isMissing && query && index === 0 ? 'primary' : undefined}
          onClick={() => void create(item, query)}
        >
          {query ? `${item.label} "${query}"` : item.label}
        </button>
      ))}
    </div>
  );
  const start = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  return (
    <SearchDialog
      key={title}
      title={title}
      placeholder="Search"
      start={start}
      find={find}
      onMissing={(query) => creatable[0] && void create(creatable[0], query)}
      footer={creatable.length > 0 ? footer : undefined}
    />
  );
};

const placeName = (story: StoryData, place: Place) => {
  if (place.page === 'scene') return story.scenes[place.scene]!.name;
  if (place.page === 'enemy') return story.enemies[place.enemy]!.name;
  return { items: 'Items', heirlooms: 'Heirlooms', starts: 'Starting places' }[place.page];
};

const ProblemList = ({ problems }: { problems: Problem[] }) => {
  const { story } = useStore();
  return (
    <div className="results">
      {problems.map(({ error, text, place }, index) => (
        <Fragment key={index}>
          {error !== problems[index - 1]?.error && <h3 className={error ? 'error' : undefined}>{error ? 'Must be fixed' : 'Warnings'}</h3>}
          <button onClick={() => go(place, { comparing: false, output: 'kick', settings: false })}>
            <span>{text}</span>
            <small>{placeName(story, place)}</small>
          </button>
        </Fragment>
      ))}
    </div>
  );
};

const Problems = ({ problems }: { problems: Problem[] }) => (
  <Modal title="Problems" onClose={close}>
    {problems.length > 0 ? <ProblemList problems={problems} /> : <p className="note padded">None.</p>}
  </Modal>
);

const GoLive = ({ problems }: { problems: Problem[] }) => {
  const { name, message, live } = useStore();
  const errors = problems.filter(({ error }) => error);
  return (
    <Modal title={errors.length > 0 ? 'Fix these first' : `Put "${name}" live?`} onClose={close}>
      {errors.length > 0 ? (
        <ProblemList problems={errors} />
      ) : (
        <>
          <p className="padded">
            Players see it on their next Refresh.{' '}
            {live
              ? 'Heroes in deleted scenes move to a starting place.'
              : 'Each story keeps its own heroes, so new players start from the beginning.'}
          </p>
          {message && <p className="padded error">{message}</p>}
          <div className="line buttons">
            <button className="primary" autoFocus onClick={() => void goLive()}>
              Go live
            </button>
            <button onClick={close}>Cancel</button>
            <span className="space" />
            {problems.length > 0 && (
              <button className="quiet" onClick={() => openDialog({ kind: 'problems' })}>
                See {countOf(problems.length, 'warning')}
              </button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
};

const Stories = () => {
  const { id, name, live, stories, story, images } = useStore();
  const [message, setMessage] = useState('');
  const afterSaving = async (next: () => unknown) => {
    await save();
    if (getState().status !== 'saved') return setMessage('Your last changes are not saved yet.');
    try {
      await next();
    } catch (error) {
      setMessage(errorText(error));
    }
  };
  const leave = (next: () => Promise<number>) => afterSaving(async () => openStory(await next()));
  const download = () =>
    Object.assign(document.createElement('a'), { href: api.exportUrl(id), download: `${name || 'Untitled'}.heirloom.json` }).click();
  const create = async () => {
    const title = await ask('Name of the new story', 'Create story');
    const icon = Object.keys(images)[0] ?? '';
    await leave(async () => (await api.create(title, emptyStory(icon, tallPictures(images)[0] ?? ''))).id);
  };
  const changeName = async () => rename(await ask('Rename this story', 'Rename', name));
  const remove = async (other: number) => {
    await api.remove(other);
    setState({ stories: await api.stories() });
  };
  return (
    <Modal title="Stories" onClose={close}>
      <div className="results">
        {stories.map((other) => (
          <div className="line story" key={other.id} data-selected={other.id === id || undefined}>
            {other.id === id ? (
              <b>{name || 'Untitled'}</b>
            ) : (
              <button className="plain" onClick={() => void leave(async () => other.id)}>
                {other.name}
              </button>
            )}
            {(other.id === id ? live : other.live) && <span>Live</span>}
            {other.id === id && (
              <button className="quiet" onClick={() => void changeName()}>
                Rename
              </button>
            )}
            {other.id !== id && !other.live && <DeleteButton label="Delete" onClick={() => void remove(other.id)} />}
          </div>
        ))}
      </div>
      {message && <p className="padded error">{message}</p>}
      <div className="line buttons">
        <button onClick={() => void create()}>New story</button>
        <button onClick={() => void leave(async () => (await api.create(`${name} copy`, story)).id)}>Copy this story</button>
        <span className="space" />
        <FileButton label="Import" accept=".json" onPick={(file) => void leave(async () => (await api.importFile(await file.text())).id)} />
        <button onClick={() => void afterSaving(download)}>Export this story</button>
      </div>
    </Modal>
  );
};

const PicturePicker = ({ tall, current, onPick }: Extract<Dialog, { kind: 'picture' }>) => {
  const { images } = useStore();
  const [message, setMessage] = useState('');
  const tallNames = tallPictures(images);
  const isSlice = (name: string) => tallNames.includes(name.replace(/-\d$/, ''));
  const names = tall ? tallNames : Object.keys(images).filter((name) => name === current || !isSlice(name));
  const upload = async (file: File) => {
    try {
      const { parts } = await readPicture(file, tall, images);
      await api.addImages(parts);
      setState({ images: { ...getState().images, ...parts } });
    } catch (error) {
      setMessage(errorText(error));
    }
  };
  return (
    <Modal title={tall ? 'Tall pictures' : 'Icons'} className={tall ? 'pictures tall' : 'pictures'} onClose={close}>
      <div className="grid">
        {names.map((name) => (
          <button
            key={name}
            title={name}
            aria-pressed={name === current}
            onClick={() => {
              onPick(name);
              close();
            }}
          >
            {tall ? ROWS.map((row) => <img key={row} src={images[sliceName(name, row)]} alt="" />) : <img src={images[name]} alt="" />}
            <small>{name}</small>
          </button>
        ))}
      </div>
      {message && <p className="padded error">{message}</p>}
      <div className="line buttons">
        <FileButton label="Upload" accept="image/*" onPick={(file) => void upload(file)} />
        <span className="note">
          {ICON_SIZE} × {tall ? TALL_HEIGHT : ICON_SIZE} pixels
        </span>
      </div>
    </Modal>
  );
};

const Ask = ({ title, button, value, onAnswer }: Extract<Dialog, { kind: 'ask' }>) => {
  const [answer, setAnswer] = useState(value);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!answer.trim()) return;
    close();
    onAnswer(answer.trim());
  };
  return (
    <Modal title={title} onClose={close}>
      <form onSubmit={submit}>
        <div className="padded">
          <input
            className="text"
            autoFocus
            aria-label={title}
            maxLength={NAME_LETTERS}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
        </div>
        <div className="line buttons">
          <button className="primary" disabled={!answer.trim()}>
            {button}
          </button>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
};
