import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { allVersions, startingPlaces } from '../server/checks.ts';
import { NODE_WIDTH, SCENE_HEIGHT } from './new.ts';
import { enemyIcon } from './preview.ts';
import { arrow, positions, routes, type Route } from './routes.ts';
import { edit, go, useStore } from './store.ts';
import { openEnemy } from './Tells.tsx';

const PADDING = 30;
const SMALLEST = 0.3;
const LARGEST = 1.5;
const ZOOM_STEP = 1.25;
const READABLE = 0.6;
const WHEEL_SPEED = 1 / 400;
const CLICK_DISTANCE = 3;

type Camera = { x: number; y: number; scale: number };

const drag = (event: PointerEvent, onMove: (x: number, y: number) => void, onEnd: (moved: boolean) => void) => {
  const target = event.currentTarget;
  let moved = false;
  const move = (next: Event) => {
    const { clientX, clientY } = next as globalThis.PointerEvent;
    const [x, y] = [clientX - event.clientX, clientY - event.clientY];
    moved ||= Math.hypot(x, y) > CLICK_DISTANCE;
    if (moved) onMove(x, y);
  };
  const end = () => {
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', end);
    target.removeEventListener('pointercancel', end);
    onEnd(moved);
  };
  target.setPointerCapture(event.pointerId);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', end);
  target.addEventListener('pointercancel', end);
};

export const StoryMap = () => {
  const { id, story, images, place } = useStore();
  const area = useRef<HTMLElement>(null);
  const [camera, setCamera] = useState<Camera>({ x: PADDING, y: PADDING, scale: 1 });
  const nodes = useMemo(() => positions(story), [story]);
  const lines = useMemo(() => routes(story), [story]);
  const starts = new Set(startingPlaces(story).map(({ scene }) => scene));
  const selected = place.page === 'scene' ? place : undefined;

  const level = ({ from, choice }: Route) => (from !== selected?.scene ? 0 : choice === selected.row - 1 ? 2 : 1);

  const fit = () => {
    const box = area.current!.getBoundingClientRect();
    const all = Object.values(nodes);
    const [left, top] = [Math.min(...all.map(({ x }) => x)), Math.min(...all.map(({ y }) => y))];
    const width = Math.max(...all.map(({ x }) => x)) + NODE_WIDTH - left;
    const height = Math.max(...all.map(({ y }) => y)) + SCENE_HEIGHT - top;
    const scale = Math.max(READABLE, Math.min(1, (box.width - 2 * PADDING) / width, (box.height - 2 * PADDING) / height));
    const start = (space: number, size: number) => Math.max(PADDING, (space - size * scale) / 2);
    setCamera({ x: start(box.width, width) - left * scale, y: start(box.height, height) - top * scale, scale });
  };
  useEffect(fit, [id]);

  const zoom = (old: Camera, factor: number, x: number, y: number): Camera => {
    const scale = Math.min(LARGEST, Math.max(SMALLEST, old.scale * factor));
    const change = scale / old.scale;
    return { scale, x: x - (x - old.x) * change, y: y - (y - old.y) * change };
  };
  const zoomBy = (factor: number) => {
    const { width, height } = area.current!.getBoundingClientRect();
    setCamera((old) => zoom(old, factor, width / 2, height / 2));
  };

  useEffect(() => {
    const element = area.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left, event.clientY - box.top];
      setCamera((old) => {
        if (!event.ctrlKey) return { ...old, x: old.x - event.deltaX, y: old.y - event.deltaY };
        return zoom(old, Math.exp(-event.deltaY * WHEEL_SPEED), x, y);
      });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const pan = (event: PointerEvent) => {
    if (event.target !== event.currentTarget) return;
    drag(
      event,
      (x, y) => setCamera({ ...camera, x: camera.x + x, y: camera.y + y }),
      () => {},
    );
  };
  const moveNode = (event: PointerEvent, node: string, onClick: () => void) => {
    if (event.button !== 0) return;
    const start = nodes[node]!;
    const group = `move ${node} ${event.timeStamp}`;
    const move = (x: number, y: number) =>
      edit(
        (draft) => void (draft.layout[node] = { x: Math.round(start.x + x / camera.scale), y: Math.round(start.y + y / camera.scale) }),
        group,
      );
    drag(event, move, (moved) => !moved && onClick());
  };

  const header = (node: string, name: string, image: string | undefined, note: string, open: () => void) => (
    <button
      className="node-name"
      onPointerDown={(event) => moveNode(event, node, open)}
      onKeyDown={(event) => event.key === 'Enter' && open()}
    >
      {image && <img src={image} alt="" draggable={false} />}
      <span>{name}</span>
      {note && <small>{note}</small>}
    </button>
  );

  return (
    <main className="middle map" ref={area} onPointerDown={pan}>
      <div className="world" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}>
        <svg>
          {lines
            .toSorted((a, b) => level(a) - level(b))
            .map((line) => (
              <g key={`${line.from} ${line.choice} ${line.to}`} data-level={level(line)}>
                <polyline points={line.points.map(({ x, y }) => `${x},${y}`).join(' ')} />
                <path d={arrow(line)} />
              </g>
            ))}
        </svg>
        {Object.entries(story.scenes).map(([scene, { name, icon, choices }]) => (
          <div
            className="node"
            key={scene}
            data-selected={selected?.scene === scene || undefined}
            style={{ left: nodes[scene]!.x, top: nodes[scene]!.y }}
          >
            {header(scene, name, images[icon], starts.has(scene) ? 'start' : '', () => go({ page: 'scene', scene, row: 0 }))}
            {choices.map((choice, index) => (
              <button
                key={choice.id}
                className="node-choice"
                data-leads={allVersions(choice).some(({ goTo, fight }) => goTo || fight) || undefined}
                aria-pressed={selected?.scene === scene && selected.row === index + 1}
                onClick={() => go({ page: 'scene', scene, row: index + 1 })}
              >
                {choice.otherwise.title}
              </button>
            ))}
          </div>
        ))}
        {Object.entries(story.enemies).map(([enemy, data]) => (
          <div className="node" key={enemy} style={{ left: nodes[enemy]!.x, top: nodes[enemy]!.y }}>
            {header(enemy, data.name, images[enemyIcon(data)], `${data.health} health`, () => openEnemy(enemy))}
          </div>
        ))}
      </div>
      <div className="zoom">
        <button className="quiet" aria-label="Zoom out" title="Ctrl + scroll" onClick={() => zoomBy(1 / ZOOM_STEP)}>
          −
        </button>
        <span>{Math.round(camera.scale * 100)}%</span>
        <button className="quiet" aria-label="Zoom in" title="Ctrl + scroll" onClick={() => zoomBy(ZOOM_STEP)}>
          +
        </button>
        <button className="quiet" onClick={fit}>
          Fit
        </button>
      </div>
    </main>
  );
};
