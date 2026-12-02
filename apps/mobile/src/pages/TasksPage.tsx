import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TaskPageItem } from '../client';
import { MobileIcon } from '../components/MobileIcon';
import { fmtTime, useMoziClient } from '../hooks/useMoziClient';
import { colors, fonts, radius, spacing } from '../theme';
import { Btn, Empty } from './ui';

export function TasksPage(): React.ReactElement {
  const store = useMoziClient();
  const { connected, tasks, error } = store.state;
  const [acting, setActing] = React.useState<string | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [newName, setNewName] = React.useState('');
  const [newCron, setNewCron] = React.useState('0 9 * * *');
  const [newPrompt, setNewPrompt] = React.useState('');
  const [createNote, setCreateNote] = React.useState<string | null>(null);
  const canTrigger = store.state.permissions?.triggerTasks ?? true;

  if (!connected) return <Empty icon="link" title="未连接节点" />;

  async function run(t: TaskPageItem): Promise<void> {
    setActing(t.taskId);
    try {
      await store.runTask(t.taskId);
    } catch {
      /* store.error 展示 */
    } finally {
      setActing(null);
    }
  }

  async function toggle(t: TaskPageItem): Promise<void> {
    setActing(t.taskId);
    try {
      await store.setTaskEnabled(t.taskId, !t.enabled);
    } catch {
      /* store.error 展示 */
    } finally {
      setActing(null);
    }
  }

  return (
    <View style={styles.list}>
      {canTrigger ? (
        <View style={styles.toolbar}>
          <Btn
            label={creating ? '收起表单' : '新建定时任务'}
            kind={creating ? 'ghost' : 'primary'}
            compact
            onPress={() => {
              setCreating((v) => !v);
              setCreateNote(null);
            }}
          />
          <Btn label="刷新" icon="refresh" kind="ghost" compact onPress={() => void store.refresh()} />
        </View>
      ) : null}

      {creating ? (
        <View style={styles.row}>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder="任务名称（如 每日巡检）"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
          />
          <TextInput
            value={newCron}
            onChangeText={setNewCron}
            placeholder="Cron（5 字段，如 0 9 * * *）"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
          />
          <TextInput
            value={newPrompt}
            onChangeText={setNewPrompt}
            placeholder="无人值守执行指令..."
            placeholderTextColor={colors.textSecondary}
            multiline
            style={styles.input}
          />
          <Btn
            label="创建任务"
            kind="primary"
            compact
            disabled={!newName.trim() || !newPrompt.trim()}
            onPress={async () => {
              const res = await store.createTask({
                name: newName.trim(),
                cron: newCron.trim() || '0 9 * * *',
                prompt: newPrompt.trim(),
              });
              if (res.ok) {
                setNewName('');
                setNewPrompt('');
                setCreating(false);
                setCreateNote('已创建定时任务');
              } else {
                setCreateNote(res.error ?? '创建失败');
              }
            }}
          />
        </View>
      ) : null}
      {createNote ? <Text style={styles.meta}>{createNote}</Text> : null}

      {tasks.length === 0 ? <Empty icon="clock" title="暂无定时任务" /> : null}
      {tasks.map((task) => {
        const isOpen = expandedId === task.taskId;
        return (
          <Pressable
            key={task.taskId}
            onPress={() => setExpandedId((prev) => (prev === task.taskId ? null : task.taskId))}
            style={[styles.row, !task.enabled ? styles.rowDisabled : null]}
          >
            <View style={styles.head}>
              <View style={styles.titleWrap}>
                <MobileIcon name="clock" color={task.enabled ? colors.accent : colors.textSecondary} />
                <View style={styles.textCol}>
                  <Text style={styles.name} numberOfLines={1}>
                    {task.name}
                  </Text>
                  <Text style={styles.meta}>
                    {task.nextRunAt ? fmtTime(task.nextRunAt) : '—'}
                  </Text>
                </View>
              </View>
              <Text style={task.enabled ? styles.statusAccent : styles.meta}>
                {task.enabled ? '已启用' : '已停用'}
              </Text>
            </View>

            {/* 按意图显隐：点击任务行后再展开次要操作按钮 */}
            {isOpen && canTrigger ? (
              <View style={styles.actions}>
                <Btn
                  label={task.enabled ? '停用' : '启用'}
                  kind="ghost"
                  compact
                  disabled={acting === task.taskId}
                  onPress={() => void toggle(task)}
                />
                <Btn
                  label="立即运行"
                  icon="play"
                  kind="primary"
                  compact
                  disabled={acting === task.taskId}
                  onPress={() => void run(task)}
                />
                <Btn
                  label="删除"
                  icon="trash"
                  kind="ghost"
                  compact
                  disabled={acting === task.taskId}
                  onPress={async () => {
                    setActing(task.taskId);
                    try {
                      await store.deleteTask(task.taskId);
                    } finally {
                      setActing(null);
                    }
                  }}
                />
              </View>
            ) : null}
          </Pressable>
        );
      })}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.s12,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s12,
  },
  input: {
    backgroundColor: colors.canvas,
    borderRadius: radius.md,
    paddingHorizontal: spacing.s12,
    paddingVertical: spacing.s8,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.text,
  },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.s20,
    gap: spacing.s16,
  },
  rowDisabled: {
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
  error: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
});
