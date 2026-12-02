import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MobileIcon } from '../components/MobileIcon';
import { useMoziClient } from '../hooks/useMoziClient';
import { colors, fonts, radius, spacing } from '../theme';
import { Btn, Row, SectionTitle, SurfaceBlock } from './ui';

const DEFAULT_URL = 'ws://localhost:8787';

export function PairPage(): React.ReactElement {
  const store = useMoziClient();
  const { connected, deviceId, deviceName, permissions, connState } = store.state;
  const [url, setUrl] = React.useState(DEFAULT_URL);
  const [code, setCode] = React.useState('');
  const [name, setName] = React.useState(deviceName);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const hasSaved = store.hasSavedCredentials();

  async function doPair(): Promise<void> {
    if (!/^\d{6}$/.test(code)) {
      setErr('请输入 6 位配对码');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await store.connect({
        url: url.trim() || DEFAULT_URL,
        pairingCode: code,
        deviceName: name.trim() || 'Mozi 移动端',
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function doReconnect(): Promise<void> {
    setBusy(true);
    setErr(null);
    try {
      await store.reconnect();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (connected && deviceId) {
    return (
      <View style={styles.stack}>
        <SurfaceBlock>
          <View style={styles.statusHead}>
            <MobileIcon name="check" color={colors.accent} />
            <Text style={styles.deviceTitle}>{deviceName}</Text>
          </View>
          <Row label="设备 ID" value={deviceId} />
          <Row label="状态" value="已连接" accent />
        </SurfaceBlock>

        <View style={styles.section}>
          <SectionTitle>权限</SectionTitle>
          <SurfaceBlock>
            <Row label="查看会话" value={permissions?.viewSessions ? '允许' : '关闭'} />
            <Row label="工作区文件" value={permissions?.viewWorkspaceFiles ? '允许' : '关闭'} />
            <Row label="下发任务" value={permissions?.sendMessage ? '允许' : '关闭'} />
            <Row
              label="审批"
              value={
                permissions?.approveRequests === 'all'
                  ? '全部'
                  : permissions?.approveRequests === 'standard'
                    ? '标准'
                    : '关闭'
              }
            />
            <Row label="定时任务" value={permissions?.triggerTasks ? '允许' : '关闭'} />
            <Row label="设备管理" value={permissions?.manageDevices ? '允许' : '关闭'} />
            <Row label="策略切换" value={permissions?.changePolicy ? '允许' : '关闭'} />
          </SurfaceBlock>
        </View>

        <Btn label="断开连接" kind="secondary" onPress={() => store.logout()} />
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      {connState === 'revoked' ? (
        <SurfaceBlock>
          <Row label="设备状态" value="已吊销" />
        </SurfaceBlock>
      ) : null}

      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={styles.label}>节点地址</Text>
          <TextInput
            style={styles.input}
            value={url}
            onChangeText={setUrl}
            placeholder="ws://localhost:8787"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>配对码</Text>
          <TextInput
            style={[styles.input, styles.codeInput]}
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            placeholderTextColor={colors.textSecondary}
            keyboardType="number-pad"
            maxLength={6}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>设备名称</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Mozi 移动端"
            placeholderTextColor={colors.textSecondary}
          />
        </View>
      </View>

      {err ? <Text style={styles.error}>{err}</Text> : null}

      <View style={styles.actions}>
        <Btn
          label={busy ? '连接中' : '配对连接'}
          kind="primary"
          onPress={() => void doPair()}
          disabled={busy || code.length !== 6}
        />
        {hasSaved ? (
          <Btn label="快速重连" kind="secondary" onPress={() => void doReconnect()} disabled={busy} />
        ) : null}
      </View>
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
  statusHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
  },
  deviceTitle: {
    fontFamily: fonts.sans,
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },
  form: {
    gap: spacing.s20,
  },
  field: {
    gap: spacing.s8,
  },
  label: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  input: {
    height: 48,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.s16,
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '400',
    color: colors.text,
  },
  codeInput: {
    fontFamily: fonts.mono,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 8,
    textAlign: 'center',
  },
  actions: {
    gap: spacing.s12,
  },
  error: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
});
