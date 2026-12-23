import { Fragment, useState, type ReactNode } from 'react';
import { ROWS } from '../server/rows.ts';
import { hoverLines, prose, type Text } from '../server/text.ts';
import type { RowView } from '../server/views.ts';
import { ROW_WIDTH, textWidth } from '../server/width.ts';

const COLORS: Record<string, string> = {
  dark_gray: '#555555',
  gray: '#aaaaaa',
  gold: '#ffaa00',
  yellow: '#ffff55',
  red: '#ff5555',
  green: '#55ff55',
  aqua: '#55ffff',
  white: '#ffffff',
};
const CODES: Record<string, string> = { 6: 'gold', 7: 'gray', 8: 'dark_gray', a: 'green', c: 'red', e: 'yellow', f: 'white' };
const ROW_NAMES = ['Story', '1', '2', '3', '4'];

export const EDITED = '\u{F0000}';

const McText = ({ text, edited }: { text: Text; edited?: ReactNode }) => (
  <span style={{ color: text.color && COLORS[text.color] }}>
    {text.text === EDITED ? edited : text.text}
    {text.extra?.map((part, i) => (
      <McText key={i} text={part} edited={edited} />
    ))}
  </span>
);

export type Editable = { value: string; onChange: (value: string) => void; label: string };

export const lettersOver = (text: string) => {
  let over = 0;
  while (textWidth(text.slice(0, text.length - over)) > ROW_WIDTH) over++;
  return over;
};

const RowInput = ({ editable, color, prefix = '' }: { editable: Editable; color?: string; prefix?: string }) => {
  const { value, label, onChange } = editable;
  const isTooLong = textWidth(prefix + value) > ROW_WIDTH;
  return (
    <input
      className={isTooLong ? 'too-long' : undefined}
      style={{ color: color && COLORS[color] }}
      aria-label={label}
      placeholder={label}
      spellCheck={false}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
};

type RowProps = {
  view: RowView;
  row: number;
  selected?: boolean;
  title?: Editable;
  detail?: Editable;
  onIcon?: () => void;
  onClick: () => void;
  onHover?: (row: number | undefined) => void;
};

export const Row = ({ view, row, selected, title, detail, onIcon, onClick, onHover }: RowProps) => {
  const [prefix, ending] = view.detail.extra ? [view.detail.extra.slice(0, -1), view.detail.extra.at(-1)!] : [[], view.detail];
  const icon = view.icon ? <img src={view.icon} alt="" /> : <span className="no-icon" />;
  return (
    <div className="row" data-selected={selected || undefined} onClick={onClick} onFocus={title || detail ? onClick : undefined}>
      {selected && onIcon ? (
        <button className="row-icon" title="Change the picture" aria-label="Change the picture" onClick={onIcon}>
          {icon}
        </button>
      ) : (
        icon
      )}
      <div className="lines">
        <div>{ROW_NAMES[row]}</div>
        <div>{title ? <RowInput editable={title} color={view.title.color} /> : <McText text={view.title} />}</div>
        <div>
          {detail ? (
            <>
              {prefix.map((part, i) => (
                <McText key={i} text={part} />
              ))}
              <RowInput editable={detail} color={ending.color} prefix={prefix.map((part) => part.text).join('')} />
            </>
          ) : (
            <McText text={view.detail} />
          )}
        </div>
      </div>
      <span className="count" onMouseEnter={() => onHover?.(row)} onMouseLeave={() => onHover?.(undefined)}>
        {view.count.online}
        <i>/</i>
        {view.count.max}
      </span>
      <span className="ping" aria-hidden />
    </div>
  );
};

const CodedLine = ({ line }: { line: string }) => {
  const [plain, ...colored] = line.split('§');
  return (
    <>
      {plain}
      {colored.map((part, i) => (
        <span key={i} style={{ color: COLORS[CODES[part[0]!] ?? 'white'] }}>
          {part.slice(1)}
        </span>
      ))}
    </>
  );
};

export const Tooltip = ({ view, marked, edited }: { view: RowView; marked?: string[]; edited?: ReactNode }) => {
  const lines = marked ?? view.hover;
  const missing = view.count.online - view.hover.length;
  return (
    <div className="tooltip">
      {lines.map((line, i) => (
        <div key={i}>{line.endsWith(EDITED) ? edited : line ? <CodedLine line={line} /> : '\u00a0'}</div>
      ))}
      {missing > 0 && <div style={{ color: COLORS.gray }}>... and {missing} more ...</div>}
    </div>
  );
};

const LAST_ROW = ROWS.length - 1;
const TOOLTIP_ABOVE = 46;
const TOOLTIP_BELOW = 38;

export const FloatingTooltip = ({ view, row }: { view: RowView; row: number }) => {
  const position =
    row > LAST_ROW / 2
      ? { bottom: `calc(${LAST_ROW - row} * var(--row) + ${TOOLTIP_ABOVE}px)` }
      : { top: `calc(${row} * var(--row) + ${TOOLTIP_BELOW}px)` };
  return (
    <div className="floating" style={position}>
      <Tooltip view={view} />
    </div>
  );
};

export const KickScreen = ({ text, edited, onBack }: { text: Text; edited?: ReactNode; onBack?: () => void }) => (
  <div className="kick">
    <div style={{ color: COLORS.gray }}>Connection Lost</div>
    <div className="message">
      <McText text={text} edited={edited} />
    </div>
    {onBack ? (
      <button className="mc-button" autoFocus onClick={onBack}>
        Back to Server List
      </button>
    ) : (
      <div className="mc-button">Back to Server List</div>
    )}
  </div>
);

const measure = (shown: HTMLElement) => {
  const isWrapped = shown.closest('.tooltip') && shown.offsetHeight > parseFloat(getComputedStyle(shown).lineHeight);
  return { minWidth: shown.offsetWidth, maxWidth: isWrapped ? shown.offsetWidth : undefined };
};

const ClickToEdit = ({ editable, placeholder, children }: { editable: Editable; placeholder: string; children: ReactNode }) => {
  const [width, setWidth] = useState<{ minWidth: number; maxWidth?: number }>();
  const { value, label, onChange } = editable;
  if (width === undefined) {
    return (
      <div className="shown" role="textbox" aria-label={label} tabIndex={0} onFocus={(event) => setWidth(measure(event.currentTarget))}>
        {children}
      </div>
    );
  }
  return (
    <textarea
      autoFocus
      style={width}
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      value={value}
      rows={value.split('\n').length}
      onFocus={(event) => event.target.setSelectionRange(value.length, value.length)}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => setWidth(undefined)}
      onKeyDown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
    />
  );
};

export const ProseEditor = (editable: Editable) => (
  <ClickToEdit editable={editable} placeholder="Write what happens">
    {editable.value ? <McText text={prose(editable.value)} /> : <span className="hint">Write what happens</span>}
  </ClickToEdit>
);

export const TooltipEditor = ({ fallback, ...editable }: Editable & { fallback?: string }) => {
  const shown = editable.value || fallback;
  return (
    <ClickToEdit editable={editable} placeholder={fallback || 'Write a tooltip'}>
      {shown ? (
        hoverLines('white', shown).map((line, i) => (
          <Fragment key={i}>
            <CodedLine line={line} />
            {'\n'}
          </Fragment>
        ))
      ) : (
        <span className="hint">Write a tooltip</span>
      )}
    </ClickToEdit>
  );
};
