import { registerRootComponent } from 'expo';
import { StatusBar } from 'expo-status-bar';
/**
 * Mozi 移动端主入口 — 苹果极简视觉体系（Geist 字体 + Reicon 矢量图标 + 4px 栅格）。
 */
import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MobileIcon, type MobileIconName } from './components/MobileIcon';
import { ensureFontsLoaded } from './fonts';
import { useMoziClient } from './hooks/useMoziClient';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { DevicePage } from './pages/DevicePage';
import { DiffReviewPage } from './pages/DiffReviewPage';
import { PairPage } from './pages/PairPage';
import { SessionsPage } from './pages/SessionsPage';
import { WorkspacePage } from './pages/WorkspacePage';
import { colors, fonts, radius, spacing } from './theme';

type TabKey = 'pair' | 'sessions' | 'diffs' | 'approvals' | 'workspace' | 'device';

const TABS: Array<{ key: TabKey; icon: MobileIconName; label: string }> = [
  { key: 'pair', icon: 'link', label: '配对' },
  { key: 'sessions', icon: 'message', label: '会话' },
  { key: 'diffs', icon: 'edit', label: '变更' },
  { key: 'approvals', icon: 'shield', label: '审批' },
  { key: 'workspace', icon: 'cpu', label: '工作台' },
  { key: 'device', icon: 'mobile', label: '设备' },
];

const TAB_TITLES: Record<TabKey, string> = {
  pair: '配对',
  sessions: '会话',
  diffs: 'Diff 审阅',
  approvals: '审批',
  workspace: '工作台',
  device: '设备',
};

export default function App(): React.ReactElement {
  React.useEffect(() => {
    ensureFontsLoaded();
  }, []);

  const client = useMoziClient();
  const [tab, setTab] = React.useState<TabKey>('pair');
  const inSessionDetail = tab === 'sessions' && Boolean(client.state.activeSessionId);
  const pendingApprovalCount = client.state.approvals.filter((a) => a.decision === null).length;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {!inSessionDetail ? (
        <View style={styles.header}>
          <Text style={styles.title}>{TAB_TITLES[tab]}</Text>
          {client.state.connected ? (
            <View style={styles.connWrap}>
              <View style={[styles.connDot, client.state.busy ? styles.connDotBusy : null]} />
              <Text style={styles.connText}>{client.state.deviceName}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {inSessionDetail ? (
        <View style={styles.detailContainer}>
          <SessionsPage />
        </View>
      ) : (
        <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
          {tab === 'pair' ? <PairPage /> : null}
          {tab === 'sessions' ? <SessionsPage /> : null}
          {tab === 'diffs' ? <DiffReviewPage /> : null}
          {tab === 'approvals' ? <ApprovalsPage /> : null}
          {tab === 'workspace' ? <WorkspacePage /> : null}
          {tab === 'device' ? <DevicePage /> : null}
        </ScrollView>
      )}

      <View style={styles.tabBar}>
        {TABS.map((item) => {
          const active = tab === item.key;
          const color = active ? colors.accent : colors.textSecondary;
          return (
            <Pressable
              key={item.key}
              style={styles.tabBtn}
              onPress={() => setTab(item.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <MobileIcon name={item.icon} color={color} />
              <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>
                {item.key === 'approvals' && pendingApprovalCount > 0
                  ? `${item.label} (${pendingApprovalCount})`
                  : item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'web' ? spacing.s24 : 52,
    paddingHorizontal: spacing.s24,
    paddingBottom: spacing.s16,
    backgroundColor: colors.canvas,
    gap: spacing.s16,
  },
  title: {
    fontFamily: fonts.sans,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  connWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s8,
  },
  connDot: {
    width: 8,
    height: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
  },
  connDotBusy: {
    backgroundColor: colors.text,
  },
  connText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  content: {
    flex: 1,
  },
  contentInner: {
    paddingHorizontal: spacing.s24,
    paddingTop: spacing.s16,
    paddingBottom: spacing.s48,
    gap: spacing.s32,
  },
  detailContainer: {
    flex: 1,
    paddingTop: Platform.OS === 'web' ? spacing.s16 : 48,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.canvas,
    paddingTop: spacing.s12,
    paddingBottom: Platform.OS === 'web' ? spacing.s16 : spacing.s24,
    paddingHorizontal: spacing.s12,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s4,
    paddingVertical: spacing.s4,
  },
  tabLabel: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: colors.accent,
    fontWeight: '500',
  },
});

registerRootComponent(App);
