import { useEffect, useMemo, useState } from 'react';
import { allVersions, DEFAULTS, namedVariables } from '../server/checks.ts';
import { startFight } from '../server/fight.ts';
import { createGame } from '../server/game.ts';
import { ownedHeirlooms } from '../server/heirs.ts';
import { ROWS, type RowIndex } from '../server/rows.ts';
import { carriedItems, newHero, type Hero, type Story } from '../server/story.ts';
import { countOf, type Text } from '../server/text.ts';
import type { RowView } from '../server/views.ts';
import { choiceTitles, RailButton, variableName } from './controls.tsx';
import { FloatingTooltip, KickScreen, Row } from './minecraft.tsx';
import { enemyIcon, HERO_NAME } from './preview.ts';
import { go, setState, useGameStory } from './store.ts';

const ACCOUNT = { uuid: 'playtest', name: HERO_NAME };
const IP = 'playtest';

type Turn = { title: string; icon: string; changes: string[]; before: Hero };

const startGame = (story: Story, hero: Hero) => {
  const player = { uuid: ACCOUNT.uuid, turn: 0, hero: structuredClone(hero) };
  const game = createGame(story, {
    players: () => [player],
    households: () => [{ ip: IP, uuid: ACCOUNT.uuid }],
    savePlayer: () => {},
    saveHousehold: () => {},
  });
  return { game, player };
};

const plain = ({ text, extra = [] }: Text): string => text + extra.map(plain).join('');

const sayValue = (value: number) => (value === 1 ? 'yes' : value === 0 ? 'no' : String(value));

const changesBetween = (story: Story, before: Hero, after: Hero) => {
  const titles = choiceTitles(story);
  const changes: string[] = [];
  if (after.generation !== before.generation) changes.push(`the hero died, now generation ${after.generation}`);
  else if (after.age !== before.age) changes.push(`${countOf(after.age - before.age, 'year')} older`);
  if (after.scene !== before.scene) changes.push(`went to ${story.scenes[after.scene]?.name}`);
  if (after.fight && !before.fight) changes.push(`fights ${story.enemies[after.fight.enemy]?.name}`);
  if (after.fight && before.fight) {
    const dealt = before.fight.enemyHealth - after.fight.enemyHealth;
    const taken = before.fight.health - after.fight.health;
    if (dealt) changes.push(`${story.enemies[after.fight.enemy]?.name} -${dealt}`);
    if (taken) changes.push(`hero -${taken}`);
  }
  if (before.fight && !after.fight && after.generation === before.generation) changes.push('the fight is over');
  for (const [name, value] of Object.entries(after.variables)) {
    if (value === (before.variables[name] ?? 0) || titles[name] !== undefined) continue;
    const label = story.items[name] ?? story.heirlooms.find(({ id }) => id === name)?.name;
    changes.push(label ? `${value > 0 ? 'got' : 'lost'} ${label}` : `${variableName(name)}: ${sayValue(value)}`);
  }
  return changes;
};

export const Playtest = ({ start }: { start: Hero }) => {
  const story = useGameStory();
  const [session, setSession] = useState(() => startGame(story, start));
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState<Text>();
  const [hovered, setHovered] = useState<number>();
  const { game, player } = session;
  const { hero } = player;

  const restart = (from: Hero, kept: Turn[] = []) => {
    setSession(startGame(story, from));
    setTurns(kept);
    setMessage(undefined);
    setHovered(undefined);
  };
  const views = useMemo(() => {
    try {
      return ROWS.map((row) => game.view(IP, row));
    } catch {
      return undefined;
    }
  }, [game, turns, message]);

  const join = (row: RowIndex, view: RowView) => {
    const before = structuredClone(player.hero);
    let result: Text;
    try {
      result = game.join(IP, row, ACCOUNT);
    } catch {
      restart(before, turns);
      setMessage({ text: 'This choice leads to something that does not exist. Nothing was chosen.', color: 'red' });
      return;
    }
    setMessage(result);
    setHovered(undefined);
    if (row > 0)
      setTurns([{ title: plain(view.title), icon: view.icon, before, changes: changesBetween(story, before, player.hero) }, ...turns]);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const row = Number(event.key) as RowIndex;
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === 'Escape') stop();
      else if (event.key === 'e') editHere();
      else if (event.key !== ' ' && ROWS.includes(row) && !message && views) join(row, views[row]!);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const stop = () => setState({ playtest: undefined });
  const editHere = () =>
    go(
      hero.fight
        ? { page: 'enemy', enemy: hero.fight.enemy, tell: hero.fight.staggered ? DEFAULTS : hero.fight.tell, slot: 'avoid' }
        : { page: 'scene', scene: hero.scene, row: 0 },
      { comparing: false },
    );
  const heroIn = (scene: string): Hero => ({
    ...newHero(scene, HERO_NAME),
    generation: hero.generation,
    variables: { ...hero.variables },
    memories: [...hero.memories],
  });
  const fromFight = (enemy: string) => {
    const scene = Object.entries(story.scenes).find(([, { choices }]) =>
      choices.some((choice) => allVersions(choice).some(({ fight }) => fight === enemy)),
    );
    const fighter = heroIn(scene?.[0] ?? start.scene);
    startFight(story, fighter, enemy, Math.random);
    restart(fighter);
  };
  const carried = [...carriedItems(story, hero.variables), ...ownedHeirlooms(story, hero).map(({ heirloom }) => heirloom.name)];

  const known = namedVariables(story)
    .filter((name) => hero.variables[name] && !story.heirlooms.some(({ id }) => id === name))
    .map((name) => `${variableName(name)}: ${sayValue(hero.variables[name]!)}`);

  return (
    <>
      <nav className="rail">
        <h2>Jump to scene</h2>
        {Object.entries(story.scenes).map(([id, { name, icon }]) => (
          <RailButton key={id} icon={icon} name={name} pressed={!hero.fight && hero.scene === id} onClick={() => restart(heroIn(id))} />
        ))}
        {Object.keys(story.enemies).length > 0 && <h2>Jump to fight</h2>}
        {Object.entries(story.enemies)
          .filter(([, { tells }]) => tells.length > 0)
          .map(([id, enemy]) => (
            <RailButton
              key={id}
              icon={enemyIcon(enemy)}
              name={enemy.name}
              pressed={hero.fight?.enemy === id}
              onClick={() => fromFight(id)}
            />
          ))}
      </nav>
      <main className="playing mc">
        {message ? (
          <KickScreen text={message} onBack={() => setMessage(undefined)} />
        ) : views ? (
          <>
            <h1>Play Multiplayer</h1>
            <div className="server-list">
              <div className="rows">
                {views.map((view, row) => (
                  <Row key={row} view={view} row={row} onClick={() => join(row as RowIndex, view)} onHover={setHovered} />
                ))}
                {hovered !== undefined && <FloatingTooltip view={views[hovered]!} row={hovered} />}
              </div>
            </div>
          </>
        ) : (
          <p>The hero is somewhere that does not exist. Go back a turn.</p>
        )}
      </main>
      <aside className="log">
        <header>
          <b>
            {hero.name}, {hero.age} years old, generation {hero.generation}
          </b>
          {carried.length > 0 ? `Carries ${carried.join(', ')}` : 'Carries nothing'}
          {known.length > 0 && <p>{known.join(', ')}</p>}
        </header>
        <div className="log-actions line">
          <button onClick={editHere} title="Shortcut: E">
            {hero.fight ? 'Edit this enemy' : 'Edit this scene'}
          </button>
          <button onClick={() => restart(start)}>Restart</button>
        </div>
        {turns.length > 0 && <h2>Click a turn to rewind</h2>}
        {turns.map(({ title, icon, changes, before }, index) => (
          <button
            className="turn"
            key={turns.length - index}
            data-quiet={changes.length === 0 || undefined}
            onClick={() => restart(before, turns.slice(index + 1))}
          >
            <img src={icon} alt="" />
            <span>{title}</span>
            {changes.length > 0 && <small>{changes.join(', ')}</small>}
          </button>
        ))}
        {turns.length === 0 && <p className="note padded">Click a row, or press 0 to 4.</p>}
      </aside>
    </>
  );
};
