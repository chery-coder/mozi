import type { PolicyMode } from '@mozi/shared';
import * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon, type AppIconName } from './AppIcon.js';
import { DesktopMenu, type DesktopMenuItem } from './DesktopMenu.js';

export interface PermissionMenuProps {
  mode: PolicyMode;
  onSelect: (mode: PolicyMode) => void;
}

const OPTIONS: Array<{ mode: PolicyMode; icon: AppIconName; labelKey: string }> = [
  { mode: 'readonly', icon: 'lock', labelKey: 'perm.request' },
  { mode: 'auto', icon: 'shield', labelKey: 'perm.auto' },
  { mode: 'full-auto', icon: 'flash', labelKey: 'perm.full' },
];

export function PermissionMenu(props: PermissionMenuProps): React.ReactElement {
  const { t } = useApp();
  const current = OPTIONS.find((o) => o.mode === props.mode) ?? OPTIONS[1]!;

  const items: DesktopMenuItem[] = OPTIONS.map((o) => ({
    id: o.mode,
    label: t(o.labelKey),
    icon: o.icon,
    active: o.mode === props.mode,
    checked: o.mode === props.mode,
    onSelect: () => props.onSelect(o.mode),
  }));

  return (
    <DesktopMenu
      items={items}
      align="left"
      placement="top"
      ariaLabel={t('perm.menu.title')}
      triggerClassName="composer-pill"
      trigger={
        <>
          <AppIcon name={current.icon} />
          <span>{t(current.labelKey)}</span>
        </>
      }
    />
  );
}
