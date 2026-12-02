import type { SessionState, SessionSummary } from '@mozi/protocol';
import type { AgentEvent } from '@mozi/shared';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MobileIcon } from '../components/MobileIcon';
import { fmtTime, useMoziClient } from '../hooks/useMoziClient';
import { colors, fonts, radius, spacing } from '../theme';
import { Btn, Empty } from './ui';

const STATE_LABEL: Record<SessionState, string> = {
  idle: '空闲',
  running: '运行中',
  pending_approval: '待审批',
  completed: '已完成',
  failed: '失败',
};

export function SessionsPage(): React.ReactElement {
  const store = useMoziClient();
  const { connected, sessions, activeSessionId, events, busy } = store.state;
  const [draft, setDraft] = React.useState('');
  const [wsEditing, setWsEditing] = React.useState(false);
  const [wsDraft, setWsDraft] = React.useState('');
  const [voiceNote, setVoiceNote] = React.useState<string | null>(null);
  const [recording, setRecording] = React.useState(false);
  const recorderRef = React.useRef<MediaRecorder | null>(null);

  const toggleVoiceCapture = async (): Promise<void> => {
    setVoiceNote(null);
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
      setRecording(false);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceNote('当前运行环境不支持浏览器录音，请使用系统输入法听写');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          const b64 = dataUrl.includes(',') ? (dataUrl.split(',')[1] ?? '') : '';
          if (!b64) return;
          void store.transcribeVoice(b64, blob.type || 'audio/webm').then((res) => {
            if (res.ok && res.text) {
              setDraft((prev) => (prev ? `${prev} ${res.text}` : res.text!));
            } else if (res.error) {
              setVoiceNote(res.error);
            }
          });
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setVoiceNote('无法访问麦克风，请检查系统权限');
    }
  };

  if (!connected) return <Empty icon="link" title="未连接节点" />;

  if (activeSessionId) {
    const session = sessions.find((s) => s.id === activeSessionId);
    const send = (): void => {
      const text = draft.trim();
      if (!text) return;
      setDraft('');
      void store.sendMessage(text);
    };

    return (
      <View style={styles.detailRoot}>
        <View style={styles.detailHead}>
          <Pressable
            style={styles.backBtn}
            onPress={() => store.closeSessionView()}
            accessibilityLabel="返回"
          >
            <MobileIcon name="angleLeft" color={colors.text} />
          </Pressable>
          <Text style={styles.detailTitle} numberOfLines={1}>
            {session?.project ?? activeSessionId.slice(0, 14)}
          </Text>
          <Btn
            label="分叉"
            kind="ghost"
            compact
            onPress={async () => {
              const newId = await store.forkSession(activeSessionId);
              if (newId) await store.attachSession(newId);
            }}
          />
          <Btn
            label="目录"
            kind="ghost"
            compact
            onPress={() => {
              setWsDraft(session?.workspace ?? '');
              setWsEditing((v) => !v);
            }}
          />
          <Text style={[styles.detailState, busy ? styles.detailStateAccent : null]}>
            {busy ? '运行中' : '空闲'}
          </Text>
        </View>

        {wsEditing ? (
          <View style={styles.wsBar}>
            <TextInput
              style={styles.wsInput}
              value={wsDraft}
              onChangeText={setWsDraft}
              placeholder="输入工作区绝对路径..."
              placeholderTextColor={colors.textSecondary}
            />
            <Btn
              label="应用"
              kind="primary"
              compact
              onPress={async () => {
                if (!wsDraft.trim()) return;
                await store.setSessionWorkspace(activeSessionId, wsDraft.trim());
                setWsEditing(false);
              }}
            />
          </View>
        ) : null}

        <ScrollView style={styles.stream} contentContainerStyle={styles.streamInner}>
          {events.length === 0 ? <Empty icon="message" title="暂无消息" /> : null}
          {events.map((item) => (
            <EventItem key={item.seq} event={item.event} />
          ))}
        </ScrollView>

        <View style={styles.composerDock}>
          {voiceNote ? <Text style={styles.voiceHint}>{voiceNote}</Text> : null}
          <View style={styles.composerBox}>
            <Pressable
              style={styles.voiceBtn}
              onPress={() => void toggleVoiceCapture()}
              accessibilityLabel={recording ? '停止语音录音' : '语音输入'}
            >
              <Text style={[styles.voiceLabel, recording ? styles.detailStateAccent : null]}>
                {recording ? '停' : '语'}
              </Text>
            </Pressable>
            <TextInput
              style={styles.composerInput}
              value={draft}
              onChangeText={setDraft}
              placeholder="输入消息"
              placeholderTextColor={colors.textSecondary}
              multiline
            />
            {busy ? (
              <Pressable
                style={styles.stopCircle}
                onPress={() => void store.abortRun()}
                accessibilityLabel="停止"
              >
                <MobileIcon name="stop" color={colors.canvas} />
              </Pressable>
            ) : (
              <Pressable
                style={[styles.sendCircle, !draft.trim() ? styles.sendDisabled : null]}
                disabled={!draft.trim()}
                onPress={send}
                accessibilityLabel="发送"
              >
                <MobileIcon name="send" color={colors.onAccent} />
              </Pressable>
            )}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      <View style={styles.listHeader}>
        <Btn
          label="新建会话"
          kind="primary"
          compact
          onPress={() => void store.createSession()}
        />
        <Btn
          label="刷新"
          icon="refresh"
          kind="ghost"
          compact
          onPress={() => void store.refresh()}
        />
      </View>
      {sessions.length === 0 ? <Empty icon="message" title="暂无会话" /> : null}
      {sessions.map((s) => (
        <SessionRow
          key={s.id}
          summary={s}
          onOpen={() => void store.attachSession(s.id)}
          onDelete={() => void store.deleteSession(s.id)}
        />
      ))}
    </View>
  );
}

function SessionRow({
  summary,
  onOpen,
  onDelete,
}: {
  summary: SessionSummary;
  onOpen: () => void;
  onDelete: () => void;
}): React.ReactElement {
  const isRunning = summary.state === 'running';
  const stateText = STATE_LABEL[summary.state] ?? STATE_LABEL.idle;
  const tokens = summary.usage ? `${summary.usage.totalTokens.toLocaleString()} tok` : '';
  const metaParts = [summary.model, tokens, fmtTime(summary.updatedAt)].filter(Boolean);

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.sessionRow, pressed ? styles.sessionRowPressed : null]}
    >
      <View style={styles.sessionMain}>
        <View style={styles.sessionHead}>
          <Text style={styles.sessionTitle} numberOfLines={1}>
            {summary.project ?? summary.id.slice(0, 16)}
          </Text>
          <Text style={[styles.sessionState, isRunning ? styles.detailStateAccent : null]}>
            {stateText}
          </Text>
        </View>
        <Text style={styles.sessionMeta} numberOfLines={1}>
          {metaParts.join(' · ')}
        </Text>
      </View>
      <Pressable
        onPress={onDelete}
        accessibilityLabel="删除会话"
        style={styles.deleteBtn}
      >
        <MobileIcon name="trash" color={colors.textSecondary} />
      </Pressable>
      <MobileIcon name="angleRight" color={colors.textSecondary} />
    </Pressable>
  );
}

function EventItem({ event }: { event: AgentEvent }): React.ReactElement | null {
  switch (event.type) {
    case 'turn.started':
      return (
        <View style={styles.userBubble}>
          <Text style={styles.bodyText}>{event.input}</Text>
        </View>
      );
    case 'message.delta':
      return <Text style={styles.bodyTextSecondary}>{event.text}</Text>;
    case 'message.completed':
      return event.message.content ? (
        <Text style={styles.bodyText}>{event.message.content}</Text>
      ) : null;
    case 'tool.requested':
      return (
        <View style={styles.toolRow}>
          <MobileIcon name="cpu" color={colors.textSecondary} />
          <Text style={styles.toolText}>{event.call.name}</Text>
        </View>
      );
    case 'tool.approval.required':
      return (
        <View style={styles.toolRow}>
          <MobileIcon name="shield" color={colors.accent} />
          <Text style={styles.toolText}>{event.call.name}</Text>
          <Text style={styles.detailStateAccent}>待审批</Text>
        </View>
      );
    case 'tool.completed':
      return (
        <View style={styles.toolRow}>
          <MobileIcon
            name={event.result.isError ? 'alert' : 'check'}
            color={event.result.isError ? colors.text : colors.accent}
          />
          <Text style={styles.metaText} numberOfLines={2}>
            {event.result.content}
          </Text>
        </View>
      );
    case 'turn.completed':
      return (
        <Text style={styles.metaText}>
          {event.usage.totalTokens.toLocaleString()} tokens
        </Text>
      );
    case 'error':
      return (
        <View style={styles.toolRow}>
          <MobileIcon name="alert" color={colors.text} />
          <Text style={styles.bodyText}>{event.error.message}</Text>
        </View>
      );
    case 'subagent.started':
      return (
        <View style={styles.toolRow}>
          <MobileIcon name="cpu" color={colors.textSecondary} />
          <Text style={styles.metaText}>{event.agentType}</Text>
        </View>
      );
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.s12,
  },
  sessionRow: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.s20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
  },
  sessionRowPressed: {
    backgroundColor: colors.surfaceHover,
  },
  sessionMain: {
    flex: 1,
    gap: spacing.s8,
  },
  sessionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s12,
  },
  sessionTitle: {
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
  },
  sessionState: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  sessionMeta: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  detailRoot: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  detailHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.s16,
    paddingBottom: spacing.s16,
    gap: spacing.s12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTitle: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  detailState: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
    paddingRight: spacing.s8,
  },
  detailStateAccent: {
    color: colors.accent,
    fontWeight: '500',
  },
  stream: {
    flex: 1,
  },
  streamInner: {
    paddingHorizontal: spacing.s24,
    paddingTop: spacing.s12,
    paddingBottom: spacing.s24,
    gap: spacing.s24,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '84%',
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.s20,
    paddingVertical: spacing.s16,
  },
  bodyText: {
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '400',
    lineHeight: 24,
    color: colors.text,
  },
  bodyTextSecondary: {
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '400',
    lineHeight: 24,
    color: colors.textSecondary,
  },
  toolRow: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.s16,
    paddingVertical: spacing.s12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
  },
  toolText: {
    flex: 1,
    fontFamily: fonts.mono,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
  metaText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  composerDock: {
    paddingHorizontal: spacing.s20,
    paddingTop: spacing.s12,
    paddingBottom: spacing.s12,
    backgroundColor: colors.canvas,
  },
  composerBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    paddingLeft: spacing.s12,
    paddingRight: spacing.s8,
    paddingVertical: spacing.s8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
  },
  composerInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 120,
    paddingVertical: spacing.s8,
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '400',
    color: colors.text,
  },
  sendCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.4,
  },
  stopCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.s12,
    marginBottom: spacing.s8,
  },
  deleteBtn: {
    padding: spacing.s4,
  },
  voiceHint: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: spacing.s8,
  },
  voiceBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceLabel: {
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  wsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s8,
    paddingHorizontal: spacing.s20,
    paddingVertical: spacing.s8,
    backgroundColor: colors.canvas,
  },
  wsInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.s12,
    paddingVertical: spacing.s8,
    fontFamily: fonts.mono,
    fontSize: 13,
    color: colors.text,
  },
});
