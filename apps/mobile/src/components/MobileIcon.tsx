/**
 * 移动端统一 Reicon 图标封装（reicon-react-native）。
 * 严格遵循设计规范：图标本体 18px，线条粗细 1.5px，置于 24px × 24px 透明外框内。
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { IconComponent } from 'reicon-react-native';
import { AlertTriangle } from 'reicon-react-native/icons/AlertTriangle';
import { AngleLeft } from 'reicon-react-native/icons/AngleLeft';
import { AngleRight } from 'reicon-react-native/icons/AngleRight';
import { Check } from 'reicon-react-native/icons/Check';
import { Clock } from 'reicon-react-native/icons/Clock';
import { Cpu } from 'reicon-react-native/icons/Cpu';
import { Edit2 } from 'reicon-react-native/icons/Edit2';
import { Link2 } from 'reicon-react-native/icons/Link2';
import { MessageSquare } from 'reicon-react-native/icons/MessageSquare';
import { Mobile } from 'reicon-react-native/icons/Mobile';
import { Pause } from 'reicon-react-native/icons/Pause';
import { Play } from 'reicon-react-native/icons/Play';
import { Refresh } from 'reicon-react-native/icons/Refresh';
import { Send2 } from 'reicon-react-native/icons/Send2';
import { ShieldCheck } from 'reicon-react-native/icons/ShieldCheck';
import { Stop } from 'reicon-react-native/icons/Stop';
import { Trash } from 'reicon-react-native/icons/Trash';
import { X } from 'reicon-react-native/icons/X';
import { colors } from '../theme';

const ICON_MAP = {
  alert: AlertTriangle,
  angleLeft: AngleLeft,
  angleRight: AngleRight,
  check: Check,
  clock: Clock,
  cpu: Cpu,
  edit: Edit2,
  link: Link2,
  message: MessageSquare,
  mobile: Mobile,
  pause: Pause,
  play: Play,
  refresh: Refresh,
  send: Send2,
  shield: ShieldCheck,
  stop: Stop,
  trash: Trash,
  x: X,
} as const satisfies Record<string, IconComponent>;

export type MobileIconName = keyof typeof ICON_MAP;

export interface MobileIconProps {
  name: MobileIconName;
  color?: string;
}

export function MobileIcon({ name, color = colors.text }: MobileIconProps): React.ReactElement {
  const IconComp = ICON_MAP[name];
  return (
    <View style={styles.frame}>
      <IconComp size={18} strokeWidth={1.5} weight="Outline" color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
});
