import { useRef, useCallback } from 'react';
import { useSetAtom, useAtom } from 'jotai';
import { messagesAtom, sessionIdAtom, isStreamingAtom, type Message } from '../atoms/session';
import { listenersAtom, listenerLogsAtom, isWatchingAtom, type ListenerLogEntry } from '../atoms/listeners';
import { projectStatusAtom } from '../atoms/project';
import { feedbacksAtom, type Feedback } from '../atoms/feedback';

/** 消息上限 */
const MESSAGE_LIMIT = 200;

/** 用户消息去重时间窗口（毫秒） */
const DEDUP_WINDOW_MS = 3000;

/** listener_log 空闲超时（毫秒） */
const WATCHING_IDLE_MS = 3000;

/**
 * 处理所有 WS 消息类型的 hook。
 * - 唯一流式 ID（递增计数器）
 * - 用户消息去重（3s 内相同 content）
 * - 消息上限 200
 * - isWatchingAtom 自动更新
 */
export function useMessageStream() {
  const setMessages = useSetAtom(messagesAtom);
  const [sessionId, setSessionId] = useAtom(sessionIdAtom);
  const setIsStreaming = useSetAtom(isStreamingAtom);
  const setListeners = useSetAtom(listenersAtom);
  const setListenerLogs = useSetAtom(listenerLogsAtom);
  const setIsWatching = useSetAtom(isWatchingAtom);
  const setProjectStatus = useSetAtom(projectStatusAtom);
  const setFeedbacks = useSetAtom(feedbacksAtom);

  // Ref-based pattern to minimize handleMessage dependencies
  const setSessionIdRef = useRef(setSessionId);
  setSessionIdRef.current = setSessionId;
  const setIsStreamingRef = useRef(setIsStreaming);
  setIsStreamingRef.current = setIsStreaming;
  const setMessagesRef = useRef(setMessages);
  setMessagesRef.current = setMessages;
  const setListenersRef = useRef(setListeners);
  setListenersRef.current = setListeners;
  const setListenerLogsRef = useRef(setListenerLogs);
  setListenerLogsRef.current = setListenerLogs;
  const setIsWatchingRef = useRef(setIsWatching);
  setIsWatchingRef.current = setIsWatching;
  const setProjectStatusRef = useRef(setProjectStatus);
  setProjectStatusRef.current = setProjectStatus;
  const setFeedbacksRef = useRef(setFeedbacks);
  setFeedbacksRef.current = setFeedbacks;

  const streamCounterRef = useRef(0);
  const activeStreamIdRef = useRef<string | null>(null);
  const watchingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trimMessages = useCallback((msgs: Message[]): Message[] => {
    if (msgs.length > MESSAGE_LIMIT) {
      const first = msgs[0];
      const rest = msgs.slice(-(MESSAGE_LIMIT - 1));
      return [first, ...rest];
    }
    return msgs;
  }, []);

  const isDuplicateUserMessage = useCallback((prev: Message[], content: string): boolean => {
    const now = Date.now();
    return prev.some(
      (m) =>
        m.type === 'user' &&
        m.content === content &&
        now - new Date(m.timestamp).getTime() < DEDUP_WINDOW_MS
    );
  }, []);

  const resetWatchingTimerRef = useRef<() => void>();
  resetWatchingTimerRef.current = () => {
    if (watchingTimerRef.current !== null) {
      clearTimeout(watchingTimerRef.current);
    }
    watchingTimerRef.current = setTimeout(() => {
      setIsWatchingRef.current(false);
    }, WATCHING_IDLE_MS);
  };

  const handleMessage = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (msg: any) => {
      switch (msg.type) {
        case 'session_info':
          setSessionIdRef.current(msg.sessionId);
          break;

        case 'assistant_message': {
          setIsStreamingRef.current(true);

          setMessagesRef.current((prev: Message[]) => {
            const activeId = activeStreamIdRef.current;
            const last = prev[prev.length - 1];

            if (activeId && last && last.id === activeId) {
              return [
                ...prev.slice(0, -1),
                { ...last, content: last.content + msg.content },
              ];
            }

            const newStreamId = `stream_${++streamCounterRef.current}`;
            activeStreamIdRef.current = newStreamId;
            const updated = [
              ...prev,
              {
                id: newStreamId,
                type: 'assistant' as const,
                content: msg.content,
                timestamp: new Date().toISOString(),
              },
            ];
            return trimMessages(updated);
          });
          break;
        }

        case 'user_message': {
          setMessagesRef.current((prev: Message[]) => {
            if (isDuplicateUserMessage(prev, msg.content)) {
              return prev;
            }
            const updated = [
              ...prev,
              {
                id: `user_${Date.now()}`,
                type: 'user' as const,
                content: msg.content,
                timestamp: new Date().toISOString(),
              },
            ];
            return trimMessages(updated);
          });
          break;
        }

        case 'result': {
          setIsStreamingRef.current(false);

          setMessagesRef.current((prev: Message[]) => {
            const activeId = activeStreamIdRef.current;
            activeStreamIdRef.current = null;

            return prev.map((m) =>
              activeId && m.id === activeId
                ? { ...m, id: `msg_${Date.now()}` }
                : m
            );
          });
          break;
        }

        case 'action_instances': {
          setMessagesRef.current((prev: Message[]) => {
            const updated = [...prev];
            for (let i = updated.length - 1; i >= 0; i--) {
              if (updated[i].type === 'assistant') {
                updated[i] = {
                  ...updated[i],
                  actions: [...(updated[i].actions || []), ...(msg.actions || [])],
                };
                break;
              }
            }
            return updated;
          });
          break;
        }

        case 'action_result': {
          setMessagesRef.current((prev: Message[]) => {
            const updated = [
              ...prev,
              {
                id: `result_${Date.now()}`,
                type: 'system' as const,
                content: msg.success
                  ? `✅ ${msg.message || 'Action completed'}`
                  : `❌ ${msg.message || 'Action failed'}`,
                timestamp: new Date().toISOString(),
              },
            ];
            return trimMessages(updated);
          });
          break;
        }

        case 'listener_list':
          setListenersRef.current(msg.listeners);
          break;

        case 'listener_log': {
          setListenerLogsRef.current((prev: Record<string, ListenerLogEntry[]>) => ({
            ...prev,
            [msg.log.listenerId]: [
              ...(prev[msg.log.listenerId] || []),
              msg.log,
            ].slice(-100),
          }));

          setIsWatchingRef.current(true);
          resetWatchingTimerRef.current?.();
          break;
        }

        case 'project_status_changed':
          setProjectStatusRef.current(msg.newStatus);
          break;

        case 'feedback_created':
          setFeedbacksRef.current((prev: Feedback[]) => [msg.feedback, ...prev]);
          break;

        case 'feedback_status_changed':
          setFeedbacksRef.current((prev: Feedback[]) =>
            prev.map((fb) =>
              fb.id === msg.feedbackId ? { ...fb, status: msg.newStatus } : fb
            )
          );
          break;

        case 'session_shared':
          console.log('Session shared:', msg.shareToken);
          break;

        case 'tool_use': {
          setMessagesRef.current((prev: Message[]) => {
            const updated = [
              ...prev,
              {
                id: `tool_${Date.now()}`,
                type: 'system' as const,
                content: `🔧 使用工具: ${msg.toolName || 'unknown'}`,
                timestamp: new Date().toISOString(),
              },
            ];
            return trimMessages(updated);
          });
          break;
        }

        case 'tool_result': {
          const resultContent = typeof msg.content === 'string'
            ? msg.content
            : Array.isArray(msg.content)
              ? msg.content.map((c: any) => typeof c === 'string' ? c : c.text || JSON.stringify(c)).join('\n')
              : JSON.stringify(msg.content);

          setMessagesRef.current((prev: Message[]) => {
            const updated = [
              ...prev,
              {
                id: `result_${Date.now()}`,
                type: 'system' as const,
                content: msg.isError
                  ? `❌ 工具执行失败: ${resultContent}`
                  : `✅ 工具执行完成: ${resultContent}`,
                timestamp: new Date().toISOString(),
              },
            ];
            return trimMessages(updated);
          });
          break;
        }

        case 'error':
          console.error('Server error:', msg.error);
          setIsStreamingRef.current(false);
          break;
      }
    },
    [
      trimMessages,
      isDuplicateUserMessage,
    ]
  );

  return { handleMessage, sessionId };
}
