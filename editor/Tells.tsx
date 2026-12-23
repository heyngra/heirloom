import { useEffect, type ReactNode } from 'react';
import { DEATH, DEFAULTS, STAGGERED, WIN, type EnemyPlace } from '../server/checks.ts';
import { angryHealth, chance } from '../server/fight.ts';
import { findTell, SLOTS, type Answer, type Answers, type Slot, type Tell, type Versions } from '../server/story.ts';
import { countOf } from '../server/text.ts';
import { BackToMap, DeleteButton, NumberField, TextField } from './controls.tsx';
import { newTell } from './new.ts';
import { summarize } from './preview.ts';
import { edit, getState, go, goToMap, inside, part, setter, useStore, type Part } from './store.ts';

export const addTell = (enemyId: string, angry = false) => {
  const id = `tell${Date.now().toString(36)}`;
  edit((draft) => {
    const enemy = draft.enemies[enemyId]!;
    if (angry) enemy.angry ??= { text: `${enemy.name} is angry now.`, tells: [] };
    (angry ? enemy.angry!.tells : enemy.tells).push(newTell(id));
  });
  go({ page: 'enemy', enemy: enemyId, tell: id });
  focusMove();
};

export const focusMove = () =>
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.enemy [aria-label="Move text"]')?.select());

export const openEnemy = (enemy: string) => {
  const first = getState().story.enemies[enemy]!.tells[0];
  go(first ? { page: 'enemy', enemy, tell: first.id } : { page: 'enemy', enemy, tell: DEFAULTS, slot: 'avoid' });
};

const outcome = ({ otherwise: { success }, variants }: Versions<Answer>) => {
  const { deals, staggers, ends, years } = success;
  const parts = [
    deals && `deals ${deals}`,
    staggers && 'it staggers',
    ends === 'win' && 'wins the fight',
    ends === 'leave' && 'gets away',
    years && `costs ${countOf(years, 'year')}`,
  ];
  if (parts.every((part) => !part)) parts.push('no damage');
  if (variants.length > 0) parts.push(countOf(variants.length + 1, 'version'));
  return parts.filter(Boolean).join(', ');
};

type AnswerRowsProps = { own: Partial<Answers>; usual: Answers; slots?: readonly Slot[]; pressed?: Slot; onSelect: (slot: Slot) => void };

const AnswerRows = ({ own, usual, slots = SLOTS, pressed, onSelect }: AnswerRowsProps) => (
  <div className="answers">
    {slots.map((slot) => {
      const versions = own[slot] ?? usual[slot];
      const { title, roll } = versions.otherwise;
      return (
        <button key={slot} data-usual={own[slot] === undefined || undefined} aria-pressed={pressed === slot} onClick={() => onSelect(slot)}>
          <i>{SLOTS.indexOf(slot) + 1}</i>
          <span>{title}</span>
          <small>{roll ? `${chance(roll.needs)}%` : 'always'}</small>
          <small>{own[slot] ? outcome(versions) : `usual, ${outcome(versions)}`}</small>
        </button>
      );
    })}
  </div>
);

const MoveFields = ({ move, onDelete }: { move: Part<Tell>; onDelete: () => void }) => {
  const { text, damage, hit } = move.value;
  return (
    <div className="move-fields">
      <div className="line">
        <TextField label="Move text" value={text} onChange={setter(move, 'text', 'move text')} />
        <DeleteButton label="Delete" onClick={onDelete} />
      </div>
      <div className="line">
        Hits for
        <NumberField label="Damage" value={damage} onChange={setter(move, 'damage')} />
        and shows
        <TextField label="Hit text" value={hit} onChange={setter(move, 'hit')} />
      </div>
    </div>
  );
};

const Section = ({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children?: ReactNode }) => (
  <section>
    <div className="line">
      <h2>{title}</h2>
      {note && <span>{note}</span>}
      <span className="space" />
      {action}
    </div>
    {children}
  </section>
);

export const Tells = ({ place }: { place: EnemyPlace }) => {
  const { story } = useStore();
  const id = place.enemy;
  const enemy = part(story, (draft) => draft.enemies[id]!);
  const { name, health, answers, tells, staggered, angry, win, death } = enemy.value;
  const remove = () => {
    edit((draft) => {
      delete draft.enemies[id];
      delete draft.layout[id];
    });
    goToMap();
  };
  useEffect(() => {
    document.querySelector('.enemy [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [place.tell, place.slot]);
  const select = (tell: string, slot?: Slot) => go({ page: 'enemy', enemy: id, tell, slot });

  const removeMove = (tell: string) => {
    enemy.edit((draft) => {
      draft.tells = draft.tells.filter((other) => other.id !== tell);
      if (draft.angry) draft.angry.tells = draft.angry.tells.filter((other) => other.id !== tell);
    });
    openEnemy(id);
  };

  const rows = (tell: string, own: Partial<Answers>, slots?: readonly Slot[]) => (
    <AnswerRows
      own={own}
      usual={answers}
      slots={slots}
      pressed={place.tell === tell ? place.slot : undefined}
      onSelect={(slot) => select(tell, slot)}
    />
  );
  const move = ({ id: tell, text, damage, answers: own = {} }: Tell) => {
    const isOpen = place.tell === tell;
    return (
      <div className="move" key={tell} data-open={isOpen || undefined}>
        {isOpen ? (
          <MoveFields key={tell} move={inside(enemy, (draft) => findTell(draft, tell)!)} onDelete={() => removeMove(tell)} />
        ) : (
          <button className="move-name" onClick={() => select(tell)}>
            <span>{text}</span>
            <small>{damage > 0 ? `hits for ${damage}` : 'does not hit'}</small>
          </button>
        )}
        {rows(tell, own, isOpen ? SLOTS : SLOTS.filter((slot) => own[slot]))}
      </div>
    );
  };
  const ending = (tell: string, title: string, text: string) => (
    <div className="move">
      <button className="move-name" aria-pressed={place.tell === tell} onClick={() => select(tell)}>
        <span>{title}</span>
        <small>{summarize(text)}</small>
      </button>
    </div>
  );

  return (
    <main className="middle">
      <div className="heading">
        <BackToMap />
        <TextField label="Enemy name" value={name} onChange={setter(enemy, 'name', 'enemy name')} />
        <NumberField label="Health" min={1} value={health} onChange={setter(enemy, 'health')} />
        health
        <span className="space" />
        <DeleteButton key={id} label="Delete enemy" onClick={remove} />
      </div>
      <div className="scroll enemy" key={id}>
        <Section
          title="Moves"
          action={
            <button title="Shortcut: T" onClick={() => addTell(id)}>
              Add move
            </button>
          }
        >
          {tells.map(move)}
        </Section>
        {angry ? (
          <Section
            title="When angry"
            note={`${angryHealth(enemy.value)} health and below`}
            action={
              <>
                <DeleteButton
                  label="Delete"
                  onClick={() => {
                    enemy.edit((draft) => void delete draft.angry);
                    select(DEFAULTS, 'avoid');
                  }}
                />
                <button onClick={() => addTell(id, true)}>Add angry move</button>
              </>
            }
          >
            <div className="line">
              <TextField
                label="What happens when it gets angry"
                value={angry.text}
                onChange={setter(
                  inside(enemy, (draft) => draft.angry!),
                  'text',
                  'angry',
                )}
              />
            </div>
            {angry.tells.map(move)}
          </Section>
        ) : (
          <Section title="When angry" note="never" action={<button onClick={() => addTell(id, true)}>Add angry move</button>} />
        )}
        <Section title="Usual answers" note="for every move">
          {rows(DEFAULTS, answers)}
        </Section>
        <Section title="When staggered">
          <div className="move" data-open>
            <div className="move-fields" onFocus={() => place.tell !== STAGGERED && select(STAGGERED)}>
              <TextField
                label="Staggered text"
                value={staggered.text}
                onChange={setter(
                  inside(enemy, (draft) => draft.staggered),
                  'text',
                  'staggered',
                )}
              />
            </div>
            {rows(STAGGERED, staggered.answers)}
          </div>
        </Section>
        <Section title="Endings">
          {ending(WIN, 'The hero wins', win.result)}
          {ending(DEATH, 'The hero dies', death.result)}
        </Section>
      </div>
    </main>
  );
};
