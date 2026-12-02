import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { DevicePageItem } from '../client';
import { MobileIcon } from '../components/MobileIcon';
import { fmtTime, useMoziClient } from '../hooks/useMoziClient';
import { colors, fonts, radius, spacing } from '../theme';
import { Btn, Empty, Row, SectionTitle, SurfaceBlock } from './ui';

export function DevicePage(): React.ReactElement {
  const store = useMoziClient();
  const { connected, devices, deviceId, deviceName, savedNodes, activeNodeUrl } = store.state;
  const canManage = store.state.permissions?.manageDevices ?? false;
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [renaming, setRenaming] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');
  const [acting, setActing] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  if (!connected || !deviceId) {
    return (
      <View style={styles.stack}>
        {savedNodes.length > 0 ? (
          <View style={styles.section}>
            <SectionTitle>已保存桌面节点</SectionTitle>
            {savedNodes.map((n) => (
              <View key={n.url} style={styles.row}>
                <View style={styles.head}>
                  <View style={styles.textCol}>
                    <Text style={styles.name}>{n.deviceName}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {n.url}
                    </Text>
                  </View>
                  <Btn
                    label="连接"
                    kind="primary"
                    compact
                    onPress={async () => {
                      setError(null);
                      try {
                        await store.switchNode(n.url);
                      } catch (e) {
                        setError(e instanceof Error ? e.message : String(e));
                      }
                    }}
                  />
                </View>
              </View>
            ))}
            {error ? <Text style={styles.meta}>{error}</Text> : null}
          </View>
        ) : null}
        <Empty icon="link" title="未连接节点" />
      </View>
    );
  }

  const self = devices.find((d) => d.deviceId === deviceId);
  const others = devices.filter((d) => d.deviceId !== deviceId);

  async function doRename(d: DevicePageItem): Promise<void> {
    const name = renameDraft.trim();
    setActing(d.deviceId);
    setError(null);
    try {
      if (name) await store.renameDevice(d.deviceId, name);
      setRenaming(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setActing(null);
    }
  }

  async function doRevoke(d: DevicePageItem): Promise<void> {
    setActing(d.deviceId);
    setError(null);
    try {
      await store.revokeDevice(d.deviceId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setActing(null);
    }
  }

  return (
    <View style={styles.stack}>
      <View style={styles.section}>
        <SectionTitle>本机</SectionTitle>
        <SurfaceBlock>
          <Row label="名称" value={deviceName} />
          <Row label="节点地址" value={activeNodeUrl ?? '—'} />
          <Row label="平台" value={self?.platform ?? 'web'} />
          <Row label="最近活跃" value={fmtTime(self?.lastSeenAt) || '—'} />
          <Row
            label="已授权限"
            multiline
            value={
              store.state.permissions
                ? [
                    store.state.permissions.sendMessage ? '发指令' : null,
                    `审批:${store.state.permissions.approveRequests}`,
                    store.state.permissions.triggerTasks ? '定时任务' : null,
                    store.state.permissions.changePolicy ? '策略/MCP' : null,
                    store.state.permissions.manageDevices ? '设备管理' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : '—'
            }
          />
        </SurfaceBlock>
      </View>

      {savedNodes.length > 1 ? (
        <View style={styles.section}>
          <SectionTitle>多桌面节点切换 ({savedNodes.length})</SectionTitle>
          {savedNodes.map((n) => {
            const isCurrent = n.url === activeNodeUrl;
            return (
              <View key={n.url} style={styles.row}>
                <View style={styles.head}>
                  <Text style={styles.name} numberOfLines={1}>
                    {n.deviceName}
                  </Text>
                  {isCurrent ? <Text style={styles.statusAccent}>当前节点</Text> : null}
                </View>
                <Text style={styles.meta} numberOfLines={2}>
                  {n.url}
                </Text>
                {!isCurrent ? (
                  <View style={styles.actions}>
                    <Btn
                      label="切换"
                      kind="primary"
                      compact
                      onPress={() => void store.switchNode(n.url)}
                    />
                    <Btn
                      label="移除"
                      kind="ghost"
                      compact
                      onPress={() => store.removeSavedNode(n.url)}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionTitle>已配对设备</SectionTitle>
        {others.length === 0 ? <Empty icon="mobile" title="暂无其他设备" /> : null}
        {others.map((dev) => {
          const isRevoked = Boolean(dev.revokedAt);
          const isOpen = selectedId === dev.deviceId || renaming === dev.deviceId;
          return (
            <Pressable
              key={dev.deviceId}
              onPress={() =>
                setSelectedId((prev) => (prev === dev.deviceId ? null : dev.deviceId))
              }
              style={[styles.row, isRevoked ? styles.rowRevoked : null]}
            >
              <View style={styles.head}>
                <View style={styles.titleWrap}>
                  <MobileIcon name="mobile" color={isRevoked ? colors.textSecondary : colors.text} />
                  <View style={styles.textCol}>
                    <Text style={styles.name} numberOfLines={1}>
                      {dev.name}
                    </Text>
                    <Text style={styles.meta}>
                      {dev.platform} · {dev.lastSeenAt ? fmtTime(dev.lastSeenAt) : '—'}
                    </Text>
                  </View>
                </View>
                <Text style={isRevoked ? styles.meta : styles.statusAccent}>
                  {isRevoked ? '已吊销' : '活跃'}
                </Text>
              </View>

              {renaming === dev.deviceId ? (
                <View style={styles.renameRow}>
                  <TextInput
                    style={styles.renameInput}
                    value={renameDraft}
                    onChangeText={setRenameDraft}
                    placeholder="新名称"
                    placeholderTextColor={colors.textSecondary}
                    autoFocus
                  />
                  <Btn
                    label="保存"
                    kind="primary"
                    compact
                    disabled={acting === dev.deviceId}
                    onPress={() => void doRename(dev)}
                  />
                  <Btn label="取消" kind="ghost" compact onPress={() => setRenaming(null)} />
                </View>
              ) : isOpen && canManage && !isRevoked ? (
                <View style={styles.actions}>
                  <Btn
                    label="重命名"
                    icon="edit"
                    kind="ghost"
                    compact
                    disabled={acting === dev.deviceId}
                    onPress={() => {
                      setRenaming(dev.deviceId);
                      setRenameDraft(dev.name);
                    }}
                  />
                  <Btn
                    label="吊销"
                    icon="trash"
                    kind="ghost"
                    compact
                    disabled={acting === dev.deviceId}
                    onPress={() => void doRevoke(dev)}
                  />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.s32,
  },
  section: {
    gap: spacing.s16,
  },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.s20,
    gap: spacing.s16,
  },
  rowRevoked: {
    opacity: 0.56,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s12,
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
  },
  textCol: {
    flex: 1,
    gap: spacing.s4,
  },
  name: {
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  meta: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  statusAccent: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.accent,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.s12,
  },
  renameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s8,
  },
  renameInput: {
    flex: 1,
    height: 36,
    backgroundColor: colors.canvas,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.s12,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.text,
  },
  error: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
});
