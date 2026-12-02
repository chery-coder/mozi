import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMoziClient } from '../hooks/useMoziClient';
import { colors, fonts, radius, spacing } from '../theme';

interface DiffItem {
  id: string;
  file: string;
  patch: string;
  sessionId: string;
  hunkIds?: string[];
}

function formatLineDiff(before: string, after: string): string {
  const oldLines = before ? before.split('\n') : [];
  const newLines = after ? after.split('\n') : [];
  const out: string[] = [];
  const max = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < max; i++) {
    const a = oldLines[i];
    const b = newLines[i];
    if (a === b) {
      if (a !== undefined) out.push(` ${a}`);
    } else {
      if (a !== undefined) out.push(`-${a}`);
      if (b !== undefined) out.push(`+${b}`);
    }
  }
  return out.join('\n');
}

function extractDiffItems(events: ReturnType<typeof useMoziClient>['state']['events']): DiffItem[] {
  const items: DiffItem[] = [];
  for (const item of events) {
    const ev = item.event;
    if (ev.type === 'tool.completed' && ev.result.display?.kind === 'diff') {
      const disp = ev.result.display;
      const hunkCount = typeof disp.hunks === 'number' && disp.hunks > 0 ? disp.hunks : 0;
      const hunkIds =
        hunkCount > 0 ? Array.from({ length: hunkCount }, (_, i) => `h${i + 1}`) : undefined;
      const patch =
        disp.before || disp.after ? formatLineDiff(disp.before, disp.after) : ev.result.content;
      items.push({
        id: `${item.seq}-${ev.callId}`,
        file: disp.file || 'workspace change',
        patch,
        sessionId: item.sessionId,
        ...(hunkIds?.length ? { hunkIds } : {}),
      });
    }
  }
  return items.reverse();
}

/**
 * 移动端 Diff Hunk 审阅页（Phase 5）：
 * 遵循苹果极简规范：无嵌套卡片、4px 间距栅格、Geist 字体、90% 中性色 + 单强调色。
 */
export function DiffReviewPage(): React.ReactElement {
  const client = useMoziClient();
  const diffs = React.useMemo(() => extractDiffItems(client.state.events), [client.state.events]);
  const [feedback, setFeedback] = React.useState('');
  const [statusNote, setStatusNote] = React.useState<string | null>(null);

  const sendReviewDecision = async (sessionId: string, text: string) => {
    if (client.state.activeSessionId !== sessionId) {
      await client.attachSession(sessionId);
    }
    await client.sendMessage(text);
    setStatusNote('已将审阅指令发回桌面节点');
    setFeedback('');
  };

  if (!client.state.connected) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>未连接节点</Text>
      </View>
    );
  }

  if (diffs.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>暂无待审阅的 Diff 变更</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {statusNote ? <Text style={styles.notice}>{statusNote}</Text> : null}
      {diffs.map((d) => (
        <View key={d.id} style={styles.block}>
          <Text style={styles.filePath}>{d.file}</Text>
          <ScrollView horizontal style={styles.codeBox}>
            <View>
              {d.patch.split('\n').slice(0, 80).map((line, idx) => {
                const isAdd = line.startsWith('+') && !line.startsWith('+++');
                const isDel = line.startsWith('-') && !line.startsWith('---');
                return (
                  <Text
                    key={idx}
                    style={[
                      styles.codeLine,
                      isAdd ? styles.codeAdd : null,
                      isDel ? styles.codeDel : null,
                    ]}
                  >
                    {line}
                  </Text>
                );
              })}
            </View>
          </ScrollView>

          <TextInput
            value={feedback}
            onChangeText={setFeedback}
            placeholder="补充修改意见（可选）"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
          />

          <View style={styles.actions}>
            {d.hunkIds?.length ? (
              <Pressable
                style={styles.primaryBtn}
                onPress={async () => {
                  const res = await client.applyDiffPartial({
                    sessionId: d.sessionId,
                    file: d.file,
                    hunkIds: d.hunkIds!,
                  });
                  setStatusNote(
                    res.ok
                      ? `已直接写回 ${d.file}（应用 ${res.applied} 处变更块）`
                      : (res.error ?? '直接写回失败'),
                  );
                }}
              >
                <Text style={styles.primaryBtnText}>直接写回</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={d.hunkIds?.length ? styles.secondaryBtn : styles.primaryBtn}
              onPress={() => sendReviewDecision(d.sessionId, `审阅通过 ${d.file}，请继续下一步。`)}
            >
              <Text style={d.hunkIds?.length ? styles.secondaryBtnText : styles.primaryBtnText}>
                批准变更
              </Text>
            </Pressable>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() =>
                sendReviewDecision(
                  d.sessionId,
                  `请修改 ${d.file}：${feedback.trim() || '请回退并重新审视边界条件'}`,
                )
              }
            >
              <Text style={styles.secondaryBtnText}>打回修改</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { gap: spacing.s24, paddingBottom: spacing.s24 },
  empty: { paddingVertical: 48, alignItems: 'center' },
  emptyTitle: { fontFamily: fonts.sans, fontSize: 16, color: colors.textSecondary },
  notice: { fontFamily: fonts.sans, fontSize: 14, color: colors.accent },
  block: { gap: spacing.s12 },
  filePath: { fontFamily: fonts.sans, fontSize: 16, fontWeight: '600', color: colors.text },
  codeBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.s12,
  },
  codeLine: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 18, color: colors.text },
  codeAdd: { color: '#15803d' },
  codeDel: { color: '#b91c1c' },
  input: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.s12,
    paddingVertical: spacing.s12,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.text,
  },
  actions: { flexDirection: 'row', gap: spacing.s12 },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: spacing.s12,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.sans, fontSize: 14, fontWeight: '600', color: '#ffffff' },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.s12,
    alignItems: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.sans, fontSize: 14, fontWeight: '500', color: colors.text },
});
