import { type ReactNode } from 'react';
import { type ScenePlace } from '../server/checks.ts';
import { ROWS } from '../server/rows.ts';
import { LIFESPAN, newHero, STARTING_AGE, type Heirloom, type StartingPlace } from '../server/story.ts';
import { deathText, titleView } from '../server/views.ts';
import { versionPart } from './controls.tsx';
import { EnemyStage } from './EnemyStage.tsx';
import { EDITED, KickScreen, ProseEditor } from './minecraft.tsx';
import { firstScene, HERO_NAME } from './preview.ts';
import { SceneStage } from './SceneStage.tsx';
import { Rows, text } from './stage-parts.tsx';
import { edit, firstPlace, inside, openDialog, part, useGameStory, useStore } from './store.ts';

export const Stage = () => {
  const { place, story } = useStore();
  if (place.page === 'enemy' && story.enemies[place.enemy]) return <EnemyStage place={place} />;
  if (place.page === 'heirlooms') return <HeirloomStage id={place.heirloom} />;
  if (place.page === 'starts') return place.rule === 'title' ? <TitleStage /> : <StartStage rule={place.rule ?? 0} />;
  const scene = place.page === 'scene' && story.scenes[place.scene] ? place : firstPlace(story);
  return <SceneStage place={scene as ScenePlace} />;
};

const DeathScreen = ({ upbringing, heirloom, edited }: { upbringing: string; heirloom?: Heirloom; edited: ReactNode }) => {
  const { story } = useStore();
  const hero = { ...newHero(firstScene(story), HERO_NAME), age: LIFESPAN };
  const heir = { ...hero, age: STARTING_AGE, generation: 2 };
  const { extra = [] } = deathText(hero, { heir, place: { scene: hero.scene, upbringing }, heirloom });
  const [first, ...rest] = extra;
  return <KickScreen text={{ text: '', extra: [{ ...first!, text: first!.text.trimStart() }, ...rest] }} edited={edited} />;
};

const HeirloomStage = ({ id }: { id?: string }) => {
  const { story } = useStore();
  const index = Math.max(
    0,
    story.heirlooms.findIndex((heirloom) => heirloom.id === id),
  );
  if (!story.heirlooms[index]) return <section className="stage empty" />;
  const heirloom = part(story, (draft) => draft.heirlooms[index]!);
  return (
    <section className="stage deaths mc">
      <DeathScreen
        key={heirloom.value.id}
        upbringing={story.starts.otherwise.places[0]!.upbringing}
        heirloom={{ ...heirloom.value, passedOn: EDITED }}
        edited={<ProseEditor {...text(heirloom, 'Death text', 'passedOn')} />}
      />
    </section>
  );
};

const StartStage = ({ rule }: { rule: number }) => {
  const { story } = useStore();
  const places = versionPart<{ places: StartingPlace[] }>(
    part(story, (draft) => draft.starts),
    rule,
  );
  return (
    <section className="stage deaths mc">
      {places.value.places.map((_, index) => {
        const place = inside(places, (draft) => draft.places[index]!);
        return (
          <DeathScreen key={`${rule} ${index}`} upbringing={EDITED} edited={<ProseEditor {...text(place, 'Upbringing', 'upbringing')} />} />
        );
      })}
    </section>
  );
};

const TitleStage = () => {
  const { story } = useStore();
  const game = useGameStory();
  const onPick = (name: string) => edit((draft) => void (draft.titlePicture = name));
  const onIcon = () => openDialog({ kind: 'picture', tall: true, current: story.titlePicture, onPick });
  return (
    <section className="stage mc">
      <Rows views={ROWS.map((row) => titleView(game, row))} texts={[{ onIcon }]} selected={0} onSelect={() => {}} />
    </section>
  );
};
