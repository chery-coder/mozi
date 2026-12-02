/**
 * 自定义下拉框（替换原生 <select>），严格遵循 Geist + Reicon + 4px 栅格规范。
 */
import * as React from 'react';
import { AppIcon } from './AppIcon.js';

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
  sub?: string;
  group?: string;
}

export interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  style?: React.CSSProperties;
  minWidth?: number;
  alignRight?: boolean;
}

export function Select(props: SelectProps): React.ReactElement {
  const { value, options, onChange, placeholder, disabled, style, minWidth, alignRight } = props;
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value);
  const triggerLabel = current
    ? current.group !== undefined
      ? `${current.group} / ${current.label}`
      : current.label
    : (placeholder ?? '');

  const renderOptions = (): Array<React.ReactElement> => {
    const out: Array<React.ReactElement> = [];
    let lastGroup: string | undefined;
    for (const o of options) {
      if (o.group !== undefined && o.group !== lastGroup) {
        out.push(
          <div key={`__group_${o.group}`} className="mozi-select-group" role="presentation">
            {o.group}
          </div>,
        );
      }
      lastGroup = o.group;
      const isSelected = o.value === value;
      out.push(
        <button
          type="button"
          key={o.value}
          role="option"
          aria-selected={isSelected}
          className={`mozi-select-option${isSelected ? ' active' : ''}`}
          onClick={() => {
            onChange(o.value);
            setOpen(false);
          }}
        >
          <span className="mozi-select-option-label">{o.label}</span>
          {isSelected ? <AppIcon name="check" /> : null}
        </button>,
      );
    }
    return out;
  };

  return (
    <div
      className={`mozi-select${disabled ? ' disabled' : ''}${open ? ' open' : ''}${alignRight ? ' align-right' : ''}`}
      ref={rootRef}
      style={{ ...(minWidth ? { minWidth } : {}), ...style }}
    >
      <button
        type="button"
        className="mozi-select-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen(!open);
        }}
      >
        <span className={`mozi-select-label${current ? '' : ' placeholder'}`}>{triggerLabel}</span>
        <span className="mozi-select-caret">
          <AppIcon name="angleDown" />
        </span>
      </button>
      {open ? (
        <div className="mozi-select-menu" role="listbox">
          {options.length === 0 ? (
            <div className="mozi-select-empty">{placeholder ?? '无选项'}</div>
          ) : (
            renderOptions()
          )}
        </div>
      ) : null}
    </div>
  );
}
