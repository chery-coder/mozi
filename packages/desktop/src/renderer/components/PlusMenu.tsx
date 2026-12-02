import type { McpServerInfo, SkillSummary } from '@mozi/protocol';
/**
 * 输入栏「+」多级菜单 — 接入 DesktopMenu（开启延时 + 关闭延时 + 安全三角区）。
 */
import * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';
import { DesktopMenu, type DesktopMenuItem } from './DesktopMenu.js';

export interface PlusMenuProps {
  workspaceLabel?: string;
  planMode: boolean;
  onTogglePlan: () => void;
  onPickWorkspace: () => void;
  onInsertMention: () => void;
  skills: SkillSummary[];
  selectedSkills: string[];
  onToggleSkill: (id: string) => void;
  mcpServers: McpServerInfo[];
  selectedMcp: string[];
  onToggleMcp: (id: string) => void;
}

export function PlusMenu(props: PlusMenuProps): React.ReactElement {
  const { t } = useApp();
  const skillSet = new Set(props.selectedSkills);
  const mcpSet = new Set(props.selectedMcp);

  const items: DesktopMenuItem[] = [
    {
      id: 'workspace',
      label: props.workspaceLabel ? props.workspaceLabel : t('chat.plus.workspace'),
      icon: 'folder',
      onSelect: props.onPickWorkspace,
    },
    {
      id: 'mention',
      label: t('chat.plus.mention'),
      icon: 'paperclip',
      onSelect: props.onInsertMention,
    },
    {
      id: 'plan',
      label: t('chat.plus.plan'),
      icon: 'layer',
      active: props.planMode,
      checked: props.planMode,
      keepOpen: true,
      onSelect: props.onTogglePlan,
    },
  ];

  if (props.skills.length > 0) {
    items.push({
      id: 'skills-sub',
      label: t('chat.plus.group.skills'),
      icon: 'magic',
      children: props.skills.map((s) => ({
        id: `skill-${s.id}`,
        label: s.name,
        icon: 'magic',
        active: skillSet.has(s.id),
        checked: skillSet.has(s.id),
        keepOpen: true,
        onSelect: () => props.onToggleSkill(s.id),
      })),
    });
  }

  if (props.mcpServers.length > 0) {
    items.push({
      id: 'mcp-sub',
      label: t('chat.plus.group.mcp'),
      icon: 'link',
      children: props.mcpServers.map((m) => ({
        id: `mcp-${m.id}`,
        label: m.id,
        icon: 'link',
        active: mcpSet.has(m.id),
        checked: mcpSet.has(m.id),
        keepOpen: true,
        onSelect: () => props.onToggleMcp(m.id),
      })),
    });
  }

  return (
    <DesktopMenu
      items={items}
      align="left"
      placement="top"
      submenuSide="right"
      ariaLabel={t('chat.plus.title')}
      triggerTitle={t('chat.plus.title')}
      triggerClassName="btn-icon"
      trigger={<AppIcon name="plus" />}
    />
  );
}
