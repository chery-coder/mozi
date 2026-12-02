/**
 * 移动端共享基础组件 — 扁平无嵌套、4px 栅格、8–40px 圆角、单一强调色。
 */
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MobileIcon, type MobileIconName } from '../components/MobileIcon';
import { colors, fonts, radius, spacing } from '../theme';

export function SurfaceBlock({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: object;
}): React.ReactElement {
  return <View style={[uiStyles.surface, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: React.ReactNode }): React.ReactElement {
  return <Text style={uiStyles.sectionTitle}>{children}</Text>;
}

export function Row({
  label,
  value,
  accent,
  multiline,
}: {
  label: string;
  value: React.ReactNode;
  accent?: boolean;
  multiline?: boolean;
}): React.ReactElement {
  return (
    <View style={[uiStyles.row, multiline ? uiStyles.rowMultiline : null]}>
      <Text style={uiStyles.rowLabel}>{label}</Text>
      <Text
        style={[uiStyles.rowValue, accent ? uiStyles.rowValueAccent : null]}
        numberOfLines={multiline ? undefined : 1}
      >
        {value}
      </Text>
    </View>
  );
}

type BtnKind = 'primary' | 'secondary' | 'ghost';

export function Btn({
  label,
  icon,
  onPress,
  kind = 'secondary',
  disabled,
  compact,
}: {
  label: string;
  icon?: MobileIconName;
  onPress: () => void;
  kind?: BtnKind;
  disabled?: boolean;
  compact?: boolean;
}): React.ReactElement {
  const isPrimary = kind === 'primary';
  const textColor = isPrimary ? colors.onAccent : colors.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        uiStyles.btn,
        compact ? uiStyles.btnCompact : null,
        isPrimary
          ? uiStyles.btnPrimary
          : kind === 'ghost'
            ? uiStyles.btnGhost
            : uiStyles.btnSecondary,
        pressed && !disabled ? uiStyles.btnPressed : null,
        disabled ? uiStyles.btnDisabled : null,
      ]}
    >
      {icon ? <MobileIcon name={icon} color={textColor} /> : null}
      <Text style={[uiStyles.btnText, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

export function Empty({
  icon,
  title,
}: {
  icon: MobileIconName;
  title: string;
}): React.ReactElement {
  return (
    <View style={uiStyles.empty}>
      <MobileIcon name={icon} color={colors.textSecondary} />
      <Text style={uiStyles.emptyTitle}>{title}</Text>
    </View>
  );
}

export const uiStyles = StyleSheet.create({
  surface: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.s20,
    gap: spacing.s16,
  },
  sectionTitle: {
    fontFamily: fonts.sans,
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s16,
    minHeight: 28,
  },
  rowMultiline: {
    alignItems: 'flex-start',
  },
  rowLabel: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
    flexShrink: 0,
  },
  rowValue: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  rowValueAccent: {
    color: colors.accent,
  },
  btn: {
    height: 44,
    paddingHorizontal: spacing.s20,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s8,
  },
  btnCompact: {
    height: 36,
    paddingHorizontal: spacing.s16,
    borderRadius: radius.md,
  },
  btnPrimary: {
    backgroundColor: colors.accent,
  },
  btnSecondary: {
    backgroundColor: colors.surface,
  },
  btnGhost: {
    backgroundColor: colors.canvas,
  },
  btnPressed: {
    opacity: 0.76,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  btnText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.s48,
    paddingHorizontal: spacing.s24,
    gap: spacing.s16,
  },
  emptyTitle: {
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '500',
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
