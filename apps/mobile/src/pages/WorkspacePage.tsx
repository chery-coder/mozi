import type { PolicyMode } from '@mozi/shared';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { fmtTime, useMoziClient } from '../hooks/useMoziClient';
import { colors, fonts, radius, spacing } from '../theme';
import { TasksPage } from './TasksPage';
import { Btn, Empty, SectionTitle } from './ui';

type WorkspaceSection = 'tasks' | 'canvas' | 'skills' | 'mcp' | 'policy' | 'pr' | 'overview';

const SECTIONS: Array<{ key: WorkspaceSection; label: string }> = [
  { key: 'tasks', label: '任务' },
  { key: 'canvas', label: '画板' },
  { key: 'skills', label: '技能' },
  { key: 'mcp', label: 'MCP' },
  { key: 'policy', label: '策略' },
  { key: 'pr', label: 'PR' },
  { key: 'overview', label: '概览' },
];

const POLICY_MODES: Array<{ key: PolicyMode; label: string }> = [
  { key: 'readonly', label: '只读' },
  { key: 'auto', label: '自动审批' },
  { key: 'full-auto', label: '完全访问' },
];

/**
 * 移动端统一工作台（Phase 5 对齐桌面端）：
 * 涵盖定时任务、Canvas 画板双向同步、技能/工作流触发、模型/策略远控与 PR/队列查看。
 */
export function WorkspacePage(): React.ReactElement {
  const store = useMoziClient();
  const {
    connected,
    sessions,
    activeSessionId,
    activeCanvas,
    skills,
    workflows,
    providers,
    policyMode,
    defaultModel,
    prs,
    queue,
    mcpServers,
    stats,
    auditEntries,
  } = store.state;
  const [section, setSection] = React.useState<WorkspaceSection>('tasks');
  const [canvasDraft, setCanvasDraft] = React.useState('');
  const [mcpId, setMcpId] = React.useState('');
  const [mcpCmd, setMcpCmd] = React.useState('');
  const [mcpArgs, setMcpArgs] = React.useState('');
  const [notice, setNotice] = React.useState<string | null>(null);

  const targetSessionId = activeSessionId ?? sessions[0]?.id ?? null;

  React.useEffect(() => {
    if (!connected) return;
    if (section === 'canvas' && targetSessionId) {
      void store.loadCanvas(targetSessionId);
    } else if (section === 'pr' && targetSessionId) {
      void store.refreshQueue(targetSessionId);
    } else if (section === 'overview') {
      void store.refreshDashboardAndAudit();
    }
  }, [connected, section, targetSessionId, store]);

  React.useEffect(() => {
    if (activeCanvas) {
      setCanvasDraft(activeCanvas.content);
    }
  }, [activeCanvas?.version, activeCanvas?.content]);

  if (!connected) return <Empty icon="link" title="未连接节点" />;

  const modelOptions: string[] = [];
  for (const p of providers) {
    const list = p.models?.length ? p.models : p.model ? [p.model] : [];
    for (const m of list) {
      const id = `${p.id}::${m}`;
      if (!modelOptions.includes(id)) modelOptions.push(id);
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.segmentBar}>
        {SECTIONS.map((s) => {
          const active = section === s.key;
          return (
            <Pressable
              key={s.key}
              onPress={() => {
                setSection(s.key);
                setNotice(null);
              }}
              style={[styles.segBtn, active ? styles.segBtnActive : null]}
            >
              <Text style={[styles.segText, active ? styles.segTextActive : null]}>{s.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {section === 'tasks' ? <TasksPage /> : null}

      {section === 'canvas' ? (
        <View style={styles.stack}>
          <View style={styles.rowBetween}>
            <SectionTitle>
              {activeCanvas ? `${activeCanvas.title} · v${activeCanvas.version}` : 'Canvas 画板'}
            </SectionTitle>
            {targetSessionId ? (
              <Btn
                label="保存同步"
                kind="primary"
                compact
                onPress={async () => {
                  await store.updateCanvas(targetSessionId, canvasDraft, 'Mobile Canvas Edit');
                  setNotice('已同步至桌面端 Canvas');
                }}
              />
            ) : null}
          </View>

          {!targetSessionId ? (
            <Empty icon="edit" title="请先创建或打开一个会话" />
          ) : (
            <>
              <TextInput
                multiline
                value={canvasDraft}
                onChangeText={setCanvasDraft}
                placeholder="输入代码或文档内容，与桌面端 Canvas 实时同源同步..."
                placeholderTextColor={colors.textSecondary}
                style={styles.canvasInput}
              />
              <View style={styles.actionRow}>
                <Btn
                  label="AI 重构"
                  kind="primary"
                  compact
                  disabled={!canvasDraft.trim()}
                  onPress={async () => {
                    const res = await store.applyCanvasAction(targetSessionId, 'refactor', canvasDraft);
                    setNotice(res.ok ? '已派发桌面端执行 Canvas 重构' : (res.error ?? '操作失败'));
                  }}
                />
                <Btn
                  label="补充类型"
                  kind="ghost"
                  compact
                  disabled={!canvasDraft.trim()}
                  onPress={async () => {
                    const res = await store.applyCanvasAction(targetSessionId, 'add_types', canvasDraft);
                    setNotice(res.ok ? '已派发类型补充任务' : (res.error ?? '操作失败'));
                  }}
                />
                <Btn
                  label="刷新"
                  icon="refresh"
                  kind="ghost"
                  compact
                  onPress={() => void store.loadCanvas(targetSessionId)}
                />
              </View>
            </>
          )}
        </View>
      ) : null}

      {section === 'skills' ? (
        <View style={styles.stack}>
          <SectionTitle>工作流 ({workflows.length})</SectionTitle>
          {workflows.length === 0 ? (
            <Empty icon="cpu" title="当前工作区暂无 .mozi/workflows" />
          ) : (
            workflows.map((wf) => (
              <View key={wf.id} style={styles.flatRow}>
                <View style={styles.flexCol}>
                  <Text style={styles.itemTitle}>{wf.name}</Text>
                  <Text style={styles.itemMeta}>
                    {wf.id} · {wf.stageCount} 阶段
                  </Text>
                </View>
                <Btn
                  label="运行"
                  icon="play"
                  kind="primary"
                  compact
                  onPress={async () => {
                    const res = await store.runWorkflow(wf.id);
                    setNotice(res.ok ? `已触发工作流 ${wf.name}` : (res.error ?? '触发失败'));
                  }}
                />
              </View>
            ))
          )}

          <SectionTitle>已加载技能 ({skills.length})</SectionTitle>
          {skills.length === 0 ? (
            <Empty icon="edit" title="暂无技能" />
          ) : (
            skills.map((sk) => (
              <View key={sk.id} style={styles.flatRow}>
                <View style={styles.flexCol}>
                  <Text style={styles.itemTitle}>{sk.name}</Text>
                  <Text style={styles.itemMeta} numberOfLines={1}>
                    {sk.description}
                  </Text>
                </View>
                <Text style={styles.itemMeta}>{sk.category}</Text>
              </View>
            ))
          )}
        </View>
      ) : null}

      {section === 'mcp' ? (
        <View style={styles.stack}>
          <View style={styles.rowBetween}>
            <SectionTitle>MCP 服务 ({mcpServers.length})</SectionTitle>
            <Btn label="刷新" icon="refresh" kind="ghost" compact onPress={() => void store.refresh()} />
          </View>
          {mcpServers.length === 0 ? (
            <Empty icon="cpu" title="暂无已配置的 MCP 服务" />
          ) : (
            mcpServers.map((srv) => (
              <View key={srv.id} style={styles.flatRow}>
                <View style={styles.flexCol}>
                  <Text style={styles.itemTitle}>{srv.id}</Text>
                  <Text style={styles.itemMeta}>
                    {srv.transport} · {srv.status} · {srv.toolCount} 工具
                    {typeof srv.latencyMs === 'number' ? ` · ${srv.latencyMs}ms` : ''}
                  </Text>
                </View>
                <View style={styles.actionRow}>
                  <Btn
                    label="重启"
                    kind="ghost"
                    compact
                    onPress={async () => {
                      await store.restartMcpServer(srv.id);
                      setNotice(`已重启 MCP: ${srv.id}`);
                    }}
                  />
                  {store.state.permissions?.changePolicy ? (
                    <Btn
                      label="移除"
                      kind="ghost"
                      compact
                      onPress={async () => {
                        await store.removeMcpServer(srv.id);
                        setNotice(`已移除 MCP: ${srv.id}`);
                      }}
                    />
                  ) : null}
                </View>
              </View>
            ))
          )}

          {store.state.permissions?.changePolicy ? (
            <View style={styles.stack}>
              <SectionTitle>新增 stdio MCP</SectionTitle>
              <TextInput
                value={mcpId}
                onChangeText={setMcpId}
                placeholder="服务 ID（如 github）"
                placeholderTextColor={colors.textSecondary}
                style={styles.lineInput}
              />
              <TextInput
                value={mcpCmd}
                onChangeText={setMcpCmd}
                placeholder="启动命令（如 npx）"
                placeholderTextColor={colors.textSecondary}
                style={styles.lineInput}
              />
              <TextInput
                value={mcpArgs}
                onChangeText={setMcpArgs}
                placeholder="参数（空格分隔，如 -y @modelcontextprotocol/server-github）"
                placeholderTextColor={colors.textSecondary}
                style={styles.lineInput}
              />
              <Btn
                label="添加服务"
                kind="primary"
                compact
                disabled={!mcpId.trim() || !mcpCmd.trim()}
                onPress={async () => {
                  const res = await store.addMcpServer({
                    id: mcpId.trim(),
                    transport: 'stdio',
                    command: mcpCmd.trim(),
                    args: mcpArgs.trim() ? mcpArgs.trim().split(/\s+/) : [],
                  });
                  if (res.ok) {
                    setMcpId('');
                    setMcpCmd('');
                    setMcpArgs('');
                    setNotice('已添加 MCP 服务');
                  } else {
                    setNotice(res.error ?? '添加失败');
                  }
                }}
              />
            </View>
          ) : (
            <Text style={styles.itemMeta}>需桌面端授予 changePolicy 权限后可增删 MCP 服务</Text>
          )}
        </View>
      ) : null}

      {section === 'overview' ? (
        <View style={styles.stack}>
          <View style={styles.rowBetween}>
            <SectionTitle>运行概览</SectionTitle>
            <Btn
              label="刷新"
              icon="refresh"
              kind="ghost"
              compact
              onPress={() => void store.refreshDashboardAndAudit()}
            />
          </View>
          {stats ? (
            <View style={styles.stack}>
              <View style={styles.flatRow}>
                <Text style={styles.itemTitle}>审批决策</Text>
                <Text style={styles.itemMeta}>
                  批准 {stats.approvals.allow} · 拒绝 {stats.approvals.deny}
                </Text>
              </View>
              <View style={styles.flatRow}>
                <Text style={styles.itemTitle}>工具调用种类</Text>
                <Text style={styles.itemMeta}>{stats.toolCalls.length} 类</Text>
              </View>
              {stats.costByModel.map((c) => (
                <View key={c.model} style={styles.flatRow}>
                  <Text style={styles.itemTitle}>{c.model}</Text>
                  <Text style={styles.itemMeta}>${c.costUsd.toFixed(4)}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Empty icon="cpu" title="暂无统计数据" />
          )}

          <SectionTitle>近期审计日志 ({auditEntries.length})</SectionTitle>
          {auditEntries.length === 0 ? (
            <Empty icon="clock" title="暂无审计记录" />
          ) : (
            auditEntries.slice(0, 15).map((entry, idx) => (
              <View key={`${entry.ts}-${idx}`} style={styles.flatRow}>
                <View style={styles.flexCol}>
                  <Text style={styles.itemTitle}>{entry.tool}</Text>
                  <Text style={styles.itemMeta} numberOfLines={1}>
                    {entry.sessionId.slice(0, 14)} · {entry.by} · {fmtTime(entry.ts)}
                  </Text>
                </View>
                <Text style={styles.itemMeta}>{entry.decision ?? '—'}</Text>
              </View>
            ))
          )}
        </View>
      ) : null}

      {section === 'policy' ? (
        <View style={styles.stack}>
          <SectionTitle>审批策略模式</SectionTitle>
          {!store.state.permissions?.changePolicy ? (
            <Text style={styles.itemMeta}>
              当前设备未授予策略变更权限（仅桌面端授权 changePolicy 后可远程修改审批模式）
            </Text>
          ) : null}
          <View style={styles.actionRow}>
            {POLICY_MODES.map((m) => (
              <Btn
                key={m.key}
                label={m.label}
                kind={policyMode === m.key ? 'primary' : 'ghost'}
                compact
                disabled={!store.state.permissions?.changePolicy}
                onPress={async () => {
                  try {
                    await store.setPolicyMode(m.key);
                    setNotice(`已切换审批模式为 ${m.label}`);
                  } catch (e) {
                    setNotice(e instanceof Error ? e.message : String(e));
                  }
                }}
              />
            ))}
          </View>

          <SectionTitle>默认执行模型</SectionTitle>
          {modelOptions.length === 0 ? (
            <Empty icon="cpu" title="桌面端暂未配置可用 Provider" />
          ) : (
            modelOptions.map((mid) => (
              <Pressable
                key={mid}
                style={styles.flatRow}
                onPress={async () => {
                  await store.setDefaultModel(mid);
                  setNotice(`已切换默认模型为 ${mid}`);
                }}
              >
                <Text style={styles.itemTitle}>{mid}</Text>
                <Text style={defaultModel === mid ? styles.accentText : styles.itemMeta}>
                  {defaultModel === mid ? '当前' : '选用'}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      {section === 'pr' ? (
        <View style={styles.stack}>
          <View style={styles.rowBetween}>
            <SectionTitle>Pull Requests ({prs.length})</SectionTitle>
            <Btn
              label="刷新"
              icon="refresh"
              kind="ghost"
              compact
              onPress={() => void store.refresh()}
            />
          </View>
          {prs.length === 0 ? (
            <Empty icon="edit" title="暂无打开的 PR" />
          ) : (
            prs.map((pr) => (
              <View key={pr.id} style={styles.flatRow}>
                <View style={styles.flexCol}>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    #{pr.id} {pr.title}
                  </Text>
                  <Text style={styles.itemMeta}>
                    {pr.branch} · +{pr.additions}/-{pr.deletions} · {pr.author}
                  </Text>
                </View>
                <Text style={styles.itemMeta}>{pr.status}</Text>
              </View>
            ))
          )}

          <SectionTitle>会话排队队列 ({queue.length})</SectionTitle>
          {queue.length === 0 ? (
            <Empty icon="clock" title="当前无排队指令" />
          ) : (
            queue.map((q, idx) => (
              <View key={q.id} style={styles.flatRow}>
                <Text style={[styles.itemTitle, styles.flexCol]} numberOfLines={1}>
                  {q.text}
                </Text>
                {targetSessionId ? (
                  <View style={styles.actionRow}>
                    {idx > 0 ? (
                      <Btn
                        label="上移"
                        kind="ghost"
                        compact
                        onPress={() => {
                          const ids = queue.map((item) => item.id);
                          const tmp = ids[idx - 1]!;
                          ids[idx - 1] = ids[idx]!;
                          ids[idx] = tmp;
                          void store.reorderQueue(targetSessionId, ids);
                        }}
                      />
                    ) : null}
                    <Btn
                      label="移除"
                      kind="ghost"
                      compact
                      onPress={() => void store.removeQueueItem(targetSessionId, q.id)}
                    />
                  </View>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.s20 },
  segmentBar: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s8 },
  segBtn: {
    paddingHorizontal: spacing.s16,
    paddingVertical: spacing.s8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  segBtnActive: { backgroundColor: colors.accent },
  segText: { fontFamily: fonts.sans, fontSize: 14, fontWeight: '500', color: colors.textSecondary },
  segTextActive: { color: colors.onAccent },
  notice: { fontFamily: fonts.sans, fontSize: 14, color: colors.accent },
  stack: { gap: spacing.s16 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s12 },
  flatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s12,
    paddingVertical: spacing.s12,
  },
  flexCol: { flex: 1, gap: spacing.s4 },
  itemTitle: { fontFamily: fonts.sans, fontSize: 15, fontWeight: '500', color: colors.text },
  itemMeta: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSecondary },
  accentText: { fontFamily: fonts.sans, fontSize: 13, fontWeight: '600', color: colors.accent },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s8 },
  canvasInput: {
    minHeight: 200,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.s16,
    fontFamily: fonts.mono,
    fontSize: 13,
    color: colors.text,
    textAlignVertical: 'top',
  },
  lineInput: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.s12,
    paddingVertical: spacing.s12,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.text,
  },
});
