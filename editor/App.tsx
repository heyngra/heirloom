import { useEffect, useMemo } from 'react';
import { findProblems } from '../server/checks.ts';
import { newHero, STARTING_AGE, type Answer, type ChoiceVersion, type Hero } from '../server/story.ts';
import { countOf } from '../server/text.ts';
import { clampVersion, RailButton } from './controls.tsx';
import { Dialogs } from './Dialogs.tsx';
import { StoryMap } from './Map.tsx';
import { addEnemy, addScene } from './new.ts';
import { Heirlooms, Items, Starts } from './Pages.tsx';
import { Playtest } from './Playtest.tsx';
import { answersOf, enemyIcon, firstScene, heroWhoSees, HERO_NAME, stageFight } from './preview.ts';
import { Stage } from './Stage.tsx';
import { ask, edit, getState, go, openDialog, redo, resolveStale, save, setState, undo, useStore, type SaveStatus } from './store.ts';
import { addTell, focusMove, openEnemy, Tells } from './Tells.tsx';
import { addVersion, Versions } from './Versions.tsx';

const STATUS: Record<SaveStatus, string> = {
  saved: 'Saved',
  saving: 'Saving',
  offline: 'Offline, kept in this browser',
  stale: 'Changed in another tab',
  rejected: 'Not saved',
};

const firstIcon = () => Object.keys(getState().images)[0] ?? '';

const focusSoon = (label: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`.stage [aria-label="${label}"]`)?.focus());

const createScene = async () => {
  const name = await ask('Name of the new scene', 'Add scene');
  const { place } = getState();
  let id = '';
  edit((draft) => void (id = addScene(draft, name, firstIcon(), place.page === 'scene' ? place.scene : undefined)));
  go({ page: 'scene', scene: id, row: 0 }, { comparing: false });
  focusSoon('Second line');
};

const createEnemy = async () => {
  const name = await ask('Name of the new enemy', 'Add enemy');
  let id = '';
  edit((draft) => void (id = addEnemy(draft, name, firstIcon())));
  openEnemy(id);
  focusMove();
};

const heroFromHere = (): Hero => {
  const { story, images, place } = getState();
  const game = { ...story, images };
  let hero = newHero(firstScene(story), HERO_NAME);
  if (place.page === 'scene' && story.scenes[place.scene]) {
    const choice = story.scenes[place.scene]!.choices[place.row - 1];
    hero = choice ? heroWhoSees<ChoiceVersion>(place.scene, choice, clampVersion(choice, place.version)) : newHero(place.scene, HERO_NAME);
  } else if (place.page === 'enemy' && story.enemies[place.enemy]?.tells.length) {
    const enemy = story.enemies[place.enemy]!;
    const slot = place.slot ?? 'avoid';
    const answers = answersOf(enemy, place.tell)[slot] ?? enemy.answers[slot];
    hero = heroWhoSees<Answer>(firstScene(story), answers, clampVersion(answers, place.version));
    stageFight(game, hero, place.enemy, place.tell);
  }
  return { ...hero, age: STARTING_AGE };
};

const startPlaytest = () => setState({ playtest: heroFromHere(), dialog: undefined });

const onShortcut = (event: KeyboardEvent) => {
  const { dialog, playtest, place, story } = getState();
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey) {
    if (key === 's') void save();
    else if (key === 'k') openDialog({ kind: 'find' });
    else if (key === 'z' && !dialog) event.shiftKey ? redo() : undo();
    else if (key === 'y' && !dialog) redo();
    else return;
    event.preventDefault();
    return;
  }
  const isTyping = event.target instanceof HTMLElement && event.target.matches('input, textarea, select');
  if (isTyping || dialog || playtest || event.altKey) return;
  if (key === 'p') startPlaytest();
  else if (key === 'n') void createScene();
  else if (key === 'v' && place.page === 'scene' && place.row > 0) addVersion(place, story);
  else if (key === 't' && place.page === 'enemy') addTell(place.enemy);
  else if (key === 'escape') setState({ comparing: false });
  else if (/^[0-4]$/.test(key) && place.page === 'scene')
    go({ page: 'scene', scene: place.scene, row: Number(key) }, key === '0' ? { comparing: false } : {});
  else return;
  event.preventDefault();
};

export const App = () => {
  const { place, story, images, playtest, comparing, status, name, live, changed, message, past, future } = useStore();
  const problems = useMemo(() => findProblems(story, new Set(Object.keys(images))), [story, images]);
  useEffect(() => {
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  const toFix = problems.filter(({ error }) => error).length;
  const isSafe = status === 'saved' || status === 'saving';
  return (
    <div className={playtest ? 'app playtest' : place.page === 'items' ? 'app single' : 'app'}>
      <header className="bar">
        <b>Heirloom</b>
        <button className="quiet stories" onClick={() => openDialog({ kind: 'stories' })}>
          {name || 'Untitled'}
        </button>
        <span className="note">{playtest ? 'Playtest' : !live ? 'Not live' : changed ? 'Live, with unpublished changes' : 'Live'}</span>
        <span className="space" />
        {playtest ? (
          <button onClick={() => setState({ playtest: undefined })} title="Shortcut: Escape">
            Stop playtest
          </button>
        ) : (
          <>
            <span className={isSafe ? 'note' : 'warning'} role="status">
              {STATUS[status]}
              {status === 'rejected' && message ? `: ${message}` : ''}
            </span>
            {status === 'stale' && (
              <>
                <button onClick={() => void resolveStale(true)}>Keep this one</button>
                <button onClick={() => void resolveStale(false)}>Open the other</button>
              </>
            )}
            <button className="quiet" data-warning={toFix > 0 || undefined} onClick={() => openDialog({ kind: 'problems' })}>
              {toFix > 0 ? `${toFix} to fix` : problems.length > 0 ? countOf(problems.length, 'warning') : 'No problems'}
            </button>
            <button className="quiet" title="Shortcut: Ctrl K" onClick={() => openDialog({ kind: 'find' })}>
              Find
            </button>
            <button className="quiet" title="Shortcut: Ctrl Z" disabled={past.length === 0} onClick={undo}>
              Undo
            </button>
            <button className="quiet" title="Shortcut: Ctrl Shift Z" disabled={future.length === 0} onClick={redo}>
              Redo
            </button>
            <button title="Shortcut: P" onClick={startPlaytest}>
              Playtest
            </button>
            <button className="primary" disabled={!isSafe} onClick={() => openDialog({ kind: 'live' })}>
              Go live
            </button>
          </>
        )}
      </header>
      {playtest ? (
        <Playtest key={JSON.stringify(playtest)} start={playtest} />
      ) : (
        <>
          <Rail />
          {place.page === 'items' && <Items />}
          {place.page === 'heirlooms' && <Heirlooms open={place.heirloom} />}
          {place.page === 'starts' && <Starts open={place.rule} />}
          {place.page === 'enemy' && story.enemies[place.enemy] && <Tells place={place} />}
          {(place.page === 'scene' || (place.page === 'enemy' && !story.enemies[place.enemy])) &&
            (comparing && place.page === 'scene' && place.row > 0 && story.scenes[place.scene] ? <Versions place={place} /> : <StoryMap />)}
          {place.page !== 'items' && <Stage />}
        </>
      )}
      <Dialogs problems={problems} />
    </div>
  );
};

const Rail = () => {
  const { place, story } = useStore();
  return (
    <nav className="rail">
      <h2>
        Scenes{' '}
        <button className="quiet" title="Shortcut: N" onClick={() => void createScene()}>
          Add
        </button>
      </h2>
      {Object.entries(story.scenes).map(([id, { name, icon }]) => (
        <RailButton
          key={id}
          icon={icon}
          name={name}
          pressed={place.page === 'scene' && place.scene === id}
          onClick={() => go({ page: 'scene', scene: id, row: 0 }, { comparing: false })}
        />
      ))}
      <h2>
        Enemies{' '}
        <button className="quiet" onClick={() => void createEnemy()}>
          Add
        </button>
      </h2>
      {Object.entries(story.enemies).map(([id, enemy]) => (
        <RailButton
          key={id}
          icon={enemyIcon(enemy)}
          name={enemy.name}
          pressed={place.page === 'enemy' && place.enemy === id}
          onClick={() => openEnemy(id)}
        />
      ))}
      <h2>Story</h2>
      <button aria-pressed={place.page === 'items'} onClick={() => go({ page: 'items' })}>
        Items
      </button>
      <button aria-pressed={place.page === 'heirlooms'} onClick={() => go({ page: 'heirlooms' })}>
        Heirlooms
      </button>
      <button aria-pressed={place.page === 'starts'} onClick={() => go({ page: 'starts' })}>
        Starting places
      </button>
      <a className="note" href="/licences.txt" target="_blank">
        Licences
      </a>
    </nav>
  );
};
