import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { allVersions, type EnemyPlace, type ScenePlace } from '../server/checks.ts';
import { type Enemy, type Scene, type Story, type Versions } from '../server/story.ts';
import { countOf } from '../server/text.ts';
import { type RowView } from '../server/views.ts';
import { Field, Segments, Select } from './controls.tsx';
import { FloatingTooltip, lettersOver, Row, type Editable } from './minecraft.tsx';
import { tallPictures } from './pictures.ts';
import { go, openDialog, setState, useStore, type Part } from './store.ts';

export const withScene = (story: Story, id: string, changes: Partial<Scene>): Story => ({
  ...story,
  scenes: { ...story.scenes, [id]: { ...story.scenes[id]!, ...changes } },
});
export const withEnemy = (story: Story, id: string, changes: Partial<Enemy>): Story => ({
  ...story,
  enemies: { ...story.enemies, [id]: { ...story.enemies[id]!, ...changes } },
});

export type RowTexts = { title?: Editable; detail?: Editable; onIcon?: () => void };

export const iconPicker = (target: Part<{ icon: string; picture?: string }>, row = 0, parent = target) => {
  const tall = parent.value.picture !== undefined;
  if (tall && row > 0) return undefined;
  const onPick = (name: string) => target.edit((draft) => void (tall ? (draft.picture = name) : (draft.icon = name)));
  return () => openDialog({ kind: 'picture', tall, current: (tall ? target.value.picture : target.value.icon) ?? '', onPick });
};

export const Rows = ({
  views,
  texts,
  selected,
  onSelect,
}: {
  views: RowView[];
  texts: RowTexts[];
  selected?: number;
  onSelect: (row: number) => void;
}) => {
  const { output, settings } = useStore();
  const [hovered, setHovered] = useState<number>();
  const isShownBelow = hovered === selected && !settings && (hovered === 0 || output === 'tooltip');
  return (
    <div className="rows mc">
      {views.map((view, row) => (
        <Row
          key={row}
          view={view}
          row={row}
          {...texts[row]}
          selected={row === selected}
          onClick={() => row !== selected && onSelect(row)}
          onHover={setHovered}
        />
      ))}
      {hovered !== undefined && !isShownBelow && <FloatingTooltip view={views[hovered]!} row={hovered} />}
    </div>
  );
};

export const text = <T,>(target: Part<T>, label: string, key: keyof T & string): Editable => ({
  label,
  value: (target.value[key] as string | undefined) ?? '',
  onChange: (value) =>
    target.edit((draft) => {
      if (key === 'hover' && value === '') delete draft[key];
      else (draft[key] as string) = value;
    }, key),
});

export const tooLong = ({ title, detail }: RowTexts, view: RowView) => {
  const odds =
    view.detail.extra
      ?.slice(0, -1)
      .map((part) => part.text)
      .join('') ?? '';
  const lines = [
    title && { name: 'Title', over: lettersOver(title.value) },
    detail && { name: 'Second line', over: lettersOver(odds + detail.value) },
  ];
  const line = lines.find((line) => line && line.over > 0);
  return line && `${line.name} is ${countOf(line.over, 'letter')} too long`;
};

const SPACE_FOR_TEXT = 260;

type LowerProps = { settings: ReactNode; only?: 'Kick screen' | 'Tooltip'; warning?: string; hasRoll?: boolean; children: ReactNode };

export const Lower = ({ settings, only, warning, hasRoll, children }: LowerProps) => {
  const { output, failed, settings: wantsSettings } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    let didFit = true;
    const measure = () => {
      const isRoomy = strip.current!.offsetHeight + SPACE_FOR_TEXT <= box.current!.clientHeight;
      if (didFit && !isRoomy && strip.current!.contains(document.activeElement)) setState({ settings: true });
      didFit = isRoomy;
      setFits(isRoomy);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box.current!);
    observer.observe(strip.current!);
    return () => observer.disconnect();
  }, []);

  const onSettings = !fits && wantsSettings;
  const isKick = only ? only === 'Kick screen' : output === 'kick';
  const shown = onSettings ? 'settings' : only ? 'only' : hasRoll && failed && isKick ? 'failed' : output;
  const kicks: [string, string][] = hasRoll
    ? [
        ['kick', 'When it works'],
        ['failed', 'When it fails'],
      ]
    : [['kick', 'Kick screen']];
  const texts: [string, string][] = only ? [['only', only]] : [...kicks, ['tooltip', 'Tooltip']];
  const tabs = fits ? texts : ([['settings', 'Settings'], ...texts] satisfies [string, string][]);
  const pickTab = (tab: string) =>
    setState(
      tab === 'settings'
        ? { settings: true }
        : { settings: false, output: tab === 'tooltip' ? 'tooltip' : 'kick', failed: tab === 'failed' },
    );
  return (
    <div className="lower" ref={box} data-tabs={!fits || undefined}>
      <div className="line tabs">
        {tabs.length > 1 ? <Segments value={shown} items={tabs} onPick={pickTab} /> : only}
        <span className="space" />
        {warning ? (
          <span className="warning">{warning}</span>
        ) : (
          !onSettings && isKick && <span className="note">"Quotes" and *stars* add color</span>
        )}
      </div>
      <div className="strip" ref={strip} data-hidden={(!fits && !wantsSettings) || undefined}>
        {settings}
      </div>
      {!onSettings && <div className="result mc">{children}</div>}
    </div>
  );
};

export const PictureField = ({ target, children }: { target: Part<{ icon: string; picture?: string }>; children?: ReactNode }) => {
  const { images } = useStore();
  const { picture } = target.value;
  const firstTall = tallPictures(images)[0];
  const setTall = (name: string | undefined) =>
    target.edit((draft) => {
      if (name === undefined) delete draft.picture;
      else draft.picture = name;
    });
  return (
    <Field label="Pictures">
      <Select
        label="Pictures"
        value={picture === undefined ? 'icons' : 'tall'}
        options={[
          { value: 'icons', label: 'an icon for each row' },
          { value: 'tall', label: 'one tall picture' },
        ]}
        onChange={(kind) => setTall(kind === 'tall' ? firstTall : undefined)}
      />
      <span className="space" />
      {children}
    </Field>
  );
};

export const VersionTabs = ({ versions, place }: { versions: Versions<unknown>; place: ScenePlace | EnemyPlace }) => (
  <Segments
    value={place.version!}
    items={allVersions(versions).map((_, i) => [i, i < versions.variants.length ? String(i + 1) : 'Otherwise'])}
    onPick={(version) => go({ ...place, version })}
  />
);
