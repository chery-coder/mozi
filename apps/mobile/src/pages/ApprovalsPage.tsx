import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileIcon } from '../components/MobileIcon';
import { type ApprovalTicket, useMoziClient } from '../hooks/useMoziClient';
import { colors, fonts, spacing } from '../theme';
import { Btn, Empty, SectionTitle, SurfaceBlock } from './ui';

export function ApprovalsPage(): React.ReactElement {
  const store = useMoziClient();
  const { connected, approvals, error } = store.state;
  const [deferred, setDeferred] = React.useState<string[]>([]);
  const [acting, setActing] = React.useState<string | null>(null);

  if (!connected) return <Empty icon="link" title="未连接节点" />;

  const pending = approvals.filter((t) => t.decision === null && !deferred.includes(t.callId));
  const resolved = approvals.filter((t) => t.decision !== null);

  async function act(ticket: ApprovalTicket, decision: 'allow' | 'deny'): Promise<void> {
    setActing(ticket.callId);
    try {
      await store.resolveApproval(ticket, decision);
    } catch {
      /* store.error 展示 */
    } finally {
      setActing(null);
    }
  }

  return (
    <View style={styles.stack}>
      <View style={styles.section}>
        <SectionTitle>待审批</SectionTitle>
        {pending.length === 0 ? <Empty icon="shield" title="暂无待审批" /> : null}
        {pending.map((ticket) => {
          const high = ticket.risk === 'high';
          return (
            <SurfaceBlock key={ticket.callId}>
              <View style={styles.head}>
                <View style={styles.titleRow}>
                  <MobileIcon
                    name={high ? 'alert' : 'shield'}
                    color={high ? colors.accent : colors.text}
                  />
                  <Text style={styles.name} numberOfLines={1}>
                    {ticket.callName}
                  </Text>
                </View>
                <Text style={[styles.risk, high ? styles.riskAccent : null]}>{ticket.risk}</Text>
              </View>

              {ticket.summary ? (
                <Text style={styles.summary} numberOfLines={3}>
                  {ticket.summary}
                </Text>
              ) : null}

              <View style={styles.actions}>
                {high ? (
                  <Btn
                    label="转交桌面"
                    kind="ghost"
                    compact
                    disabled={acting === ticket.callId}
                    onPress={() => setDeferred([...deferred, ticket.callId])}
                  />
                ) : (
                  <>
                    <Btn
                      label="拒绝"
                      kind="ghost"
                      compact
                      disabled={acting === ticket.callId}
                      onPress={() => void act(ticket, 'deny')}
                    />
                    <Btn
                      label="批准"
                      kind="primary"
                      compact
                      disabled={acting === ticket.callId}
                      onPress={() => void act(ticket, 'allow')}
                    />
                  </>
                )}
              </View>
            </SurfaceBlock>
          );
        })}
      </View>

      {resolved.length > 0 ? (
        <View style={styles.section}>
          <SectionTitle>已处理</SectionTitle>
          {resolved.map((ticket) => (
            <SurfaceBlock key={ticket.callId}>
              <View style={styles.head}>
                <Text style={styles.resolvedName} numberOfLines={1}>
                  {ticket.callName}
                </Text>
                <Text style={ticket.decision === 'allow' ? styles.riskAccent : styles.risk}>
                  {ticket.decision === 'allow' ? '已批准' : '已拒绝'}
                </Text>
              </View>
            </SurfaceBlock>
          ))}
        </View>
      ) : null}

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
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s12,
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
  },
  name: {
    flex: 1,
    fontFamily: fonts.mono,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  risk: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  riskAccent: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.accent,
  },
  summary: {
    fontFamily: fonts.mono,
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
    color: colors.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.s12,
  },
  resolvedName: {
    flex: 1,
    fontFamily: fonts.mono,
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  error: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
});
