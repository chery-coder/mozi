/**
 * 桌面端多级菜单组件（DesktopMenu）。
 *
 * 严格实现桌面级多级菜单交互规范：
 *   1. 开启延时（OPEN_DELAY_MS = 120ms）：快速滑过父菜单项时不抖动闪现子菜单；
 *   2. 关闭延时（CLOSE_DELAY_MS = 220ms）：短暂移出不立即关闭；
 *   3. 安全三角区（Safe Triangle）：鼠标从父菜单项 A 移向已展开子菜单 B 时，
 *      以当前锚点与子菜单 B 上下边缘端点形成三角形，鼠标处于三角区内期间
 *      保持子菜单 B 打开，暂缓切换到途经的其他菜单项。
 */
import * as React from 'react';
import {
  type Point2D,
  type RectBounds,
  isPointInSafeTriangle,
} from '../../shared/menu-triangle.js';
import { AppIcon, type AppIconName } from './AppIcon.js';

export interface DesktopMenuItem {
  id: string;
  label: string;
  icon?: AppIconName;
  active?: boolean;
  checked?: boolean;
  disabled?: boolean;
  /** 动作型菜单项是否保持菜单打开（例如多选复选框）。 */
  keepOpen?: boolean;
  onSelect?: () => void;
  /** 子菜单项列表（存在时该项作为父级触发器）。 */
  children?: DesktopMenuItem[];
}

export interface DesktopMenuProps {
  items: DesktopMenuItem[];
  trigger: React.ReactNode;
  triggerClassName?: string;
  triggerTitle?: string;
  ariaLabel: string;
  /** 主菜单水平对齐方式。 */
  align?: 'left' | 'right';
  /** 主菜单弹出方向（向上或向下）。 */
  placement?: 'bottom' | 'top';
  /** 子菜单优先展开方向。 */
  submenuSide?: 'left' | 'right';
  openDelayMs?: number;
  closeDelayMs?: number;
  onOpenChange?: (open: boolean) => void;
}

const DEFAULT_OPEN_DELAY_MS = 120;
const DEFAULT_CLOSE_DELAY_MS = 220;

interface SubmenuPanelProps {
  items: DesktopMenuItem[];
  side: 'left' | 'right';
  openDelayMs: number;
  closeDelayMs: number;
  onCloseAll: () => void;
  panelRef?: (el: HTMLDivElement | null) => void;
}

function MenuLevelList({
  items,
  side,
  openDelayMs,
  closeDelayMs,
  onCloseAll,
  panelRef,
}: SubmenuPanelProps): React.ReactElement {
  const [openSubId, setOpenSubId] = React.useState<string | null>(null);
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const submenuElRef = React.useRef<HTMLDivElement | null>(null);
  const anchorPointRef = React.useRef<Point2D | null>(null);
  const openSubIdRef = React.useRef<string | null>(null);

  openSubIdRef.current = openSubId;

  const clearTimers = React.useCallback((): void => {
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => () => clearTimers(), [clearTimers]);

  const getSubmenuRect = (): RectBounds | null => {
    const el = submenuElRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  };

  const scheduleSwitchTo = (nextSubId: string | null): void => {
    clearTimers();
    if (nextSubId === openSubIdRef.current) return;

    if (nextSubId !== null) {
      openTimerRef.current = window.setTimeout(() => {
        setOpenSubId(nextSubId);
      }, openDelayMs);
    } else {
      closeTimerRef.current = window.setTimeout(() => {
        setOpenSubId(null);
      }, closeDelayMs);
    }
  };

  const handleRowMouseMove = (
    item: DesktopMenuItem,
    e: React.MouseEvent<HTMLDivElement>,
  ): void => {
    const cursor: Point2D = { x: e.clientX, y: e.clientY };
    const currentSubId = openSubIdRef.current;
    const targetSubId = item.children && item.children.length > 0 ? item.id : null;

    // 当鼠标位于当前已展开父项上，持续更新安全三角锚点
    if (currentSubId && currentSubId === item.id) {
      anchorPointRef.current = cursor;
      clearTimers();
      return;
    }

    // 已有子菜单 B 打开，且鼠标移到其他兄弟项上：检测安全三角区
    if (currentSubId && currentSubId !== item.id) {
      const rect = getSubmenuRect();
      const anchor = anchorPointRef.current;
      if (rect && anchor && isPointInSafeTriangle(cursor, anchor, rect)) {
        // 处于安全三角区内：保持子菜单 B 打开，仅设置关闭/切换延时兜底
        if (closeTimerRef.current == null && openTimerRef.current == null) {
          closeTimerRef.current = window.setTimeout(() => {
            setOpenSubId(targetSubId);
          }, closeDelayMs);
        }
        return;
      }
    }

    // 离开安全三角区或无子菜单打开：按开启/关闭延时切换
    if (targetSubId) {
      anchorPointRef.current = cursor;
    }
    scheduleSwitchTo(targetSubId);
  };

  const handleRowMouseEnter = (
    item: DesktopMenuItem,
    e: React.MouseEvent<HTMLDivElement>,
  ): void => {
    handleRowMouseMove(item, e);
  };

  const handleListMouseLeave = (): void => {
    if (openSubIdRef.current != null) {
      clearTimers();
      closeTimerRef.current = window.setTimeout(() => {
        setOpenSubId(null);
      }, closeDelayMs);
    }
  };

  const handleSubmenuEnter = (): void => {
    clearTimers();
  };

  return (
    <div
      className="dmenu-panel"
      role="menu"
      ref={panelRef}
      onMouseLeave={handleListMouseLeave}
    >
      {items.map((item) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const isSubOpen = hasChildren && openSubId === item.id;

        return (
          <div
            key={item.id}
            className="dmenu-row-wrap"
            onMouseEnter={(e) => handleRowMouseEnter(item, e)}
            onMouseMove={(e) => handleRowMouseMove(item, e)}
          >
            <button
              type="button"
              role={
                item.checked !== undefined
                  ? 'menuitemcheckbox'
                  : hasChildren
                    ? 'menuitem'
                    : 'menuitem'
              }
              aria-checked={item.checked}
              aria-haspopup={hasChildren ? 'menu' : undefined}
              aria-expanded={hasChildren ? isSubOpen : undefined}
              disabled={item.disabled}
              className={`dmenu-item${item.active ? ' active' : ''}${isSubOpen ? ' sub-open' : ''}`}
              onClick={() => {
                if (item.disabled) return;
                if (hasChildren) {
                  clearTimers();
                  setOpenSubId((prev) => (prev === item.id ? null : item.id));
                  return;
                }
                item.onSelect?.();
                if (!item.keepOpen) {
                  onCloseAll();
                }
              }}
            >
              {item.icon ? <AppIcon name={item.icon} /> : null}
              <span className="dmenu-label">{item.label}</span>
              {item.checked ? (
                <span className="dmenu-trailing">
                  <AppIcon name="check" />
                </span>
              ) : hasChildren ? (
                <span className="dmenu-trailing">
                  <AppIcon name={side === 'left' ? 'angleLeft' : 'angleRight'} />
                </span>
              ) : null}
            </button>

            {isSubOpen && item.children ? (
              <div
                className={`dmenu-submenu side-${side}`}
                onMouseEnter={handleSubmenuEnter}
              >
                <MenuLevelList
                  items={item.children}
                  side={side}
                  openDelayMs={openDelayMs}
                  closeDelayMs={closeDelayMs}
                  onCloseAll={onCloseAll}
                  panelRef={(el) => {
                    submenuElRef.current = el;
                  }}
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function DesktopMenu({
  items,
  trigger,
  triggerClassName,
  triggerTitle,
  ariaLabel,
  align = 'right',
  placement = 'bottom',
  submenuSide,
  openDelayMs = DEFAULT_OPEN_DELAY_MS,
  closeDelayMs = DEFAULT_CLOSE_DELAY_MS,
  onOpenChange,
}: DesktopMenuProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);

  const setOpenState = React.useCallback(
    (next: boolean): void => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  React.useEffect(() => {
    if (!open) return undefined;
    const onDocDown = (e: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenState(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpenState(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, setOpenState]);

  const resolvedSubSide = submenuSide ?? (align === 'right' ? 'left' : 'right');

  return (
    <div className={`dmenu-root${open ? ' is-open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className={triggerClassName ? `dmenu-trigger ${triggerClassName}` : 'dmenu-trigger'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={triggerTitle}
        onClick={() => setOpenState(!open)}
      >
        {trigger}
      </button>

      {open ? (
        <div
          className={`dmenu-popover align-${align} place-${placement}`}
          aria-label={ariaLabel}
        >
          <MenuLevelList
            items={items}
            side={resolvedSubSide}
            openDelayMs={openDelayMs}
            closeDelayMs={closeDelayMs}
            onCloseAll={() => setOpenState(false)}
          />
        </div>
      ) : null}
    </div>
  );
}
