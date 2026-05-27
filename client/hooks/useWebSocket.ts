import { useEffect, useRef, useCallback } from 'react';
import { useSetAtom, useAtom } from 'jotai';
import { messagesAtom, sessionIdAtom, isConnectedAtom, type Message } from '../atoms/session';
import { actionInstancesAtom } from '../atoms/actions';
import { listenersAtom, listenerLogsAtom, type ListenerLogEntry } from '../atoms/listeners';
import { projectStatusAtom } from '../atoms/project';
import { feedbacksAtom, type Feedback } from '../atoms/feedback';

export function useWebSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const setMessages = useSetAtom(messagesAtom);
  const [sessionId, setSessionId] = useAtom(sessionIdAtom);
  const setIsConnected = useSetAtom(isConnectedAtom);
  const setActionInstances = useSetAtom(actionInstancesAtom);
  const setListeners = useSetAtom(listenersAtom);
  const setListenerLogs = useSetAtom(listenerLogsAtom);
  const setProjectStatus = useSetAtom(projectStatusAtom);
  const setFeedbacks = useSetAtom(feedbacksAtom);

  const connect = useCallback(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const ws = new WebSocket(`${protocol}//${host}/ws`);

    ws.onopen = () => {
      console.log('WebSocket connected');
      setIsConnected(true);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);

        switch (msg.type) {
          case 'session_info':
            setSessionId(msg.sessionId);
            break;

          case 'assistant_message':
            setMessages((prev: Message[]) => {
              const last = prev[prev.length - 1];
              if (last && last.type === 'assistant' && last.id === 'streaming') {
                return [
                  ...prev.slice(0, -1),
                  { ...last, content: last.content + msg.content },
                ];
              }
              return [...prev, {
                id: 'streaming',
                type: 'assistant',
                content: msg.content,
                timestamp: new Date().toISOString(),
              }];
            });
            break;

          case 'user_message':
            setMessages((prev: Message[]) => [...prev, {
              id: `user_${Date.now()}`,
              type: 'user',
              content: msg.content,
              timestamp: new Date().toISOString(),
            }]);
            break;

          case 'result':
            setMessages((prev: Message[]) => prev.map(m =>
              m.id === 'streaming' ? { ...m, id: `msg_${Date.now()}` } : m
            ));
            break;

          case 'action_instances':
            setMessages((prev: Message[]) => {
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

          case 'action_result':
            setMessages((prev: Message[]) => [...prev, {
              id: `result_${Date.now()}`,
              type: 'system',
              content: msg.success ? `✅ ${msg.message || 'Action completed'}` : `❌ ${msg.message || 'Action failed'}`,
              timestamp: new Date().toISOString(),
            }]);
            break;

          case 'listener_list':
            setListeners(msg.listeners);
            break;

          case 'listener_log':
            setListenerLogs((prev: Record<string, ListenerLogEntry[]>) => ({
              ...prev,
              [msg.log.listenerId]: [
                ...(prev[msg.log.listenerId] || []),
                msg.log,
              ].slice(-100),
            }));
            break;

          case 'project_status_changed':
            setProjectStatus(msg.newStatus);
            break;

          case 'feedback_created':
            setFeedbacks((prev: Feedback[]) => [msg.feedback, ...prev]);
            break;

          case 'feedback_status_changed':
            setFeedbacks((prev: Feedback[]) =>
              prev.map(fb => fb.id === msg.feedbackId ? { ...fb, status: msg.newStatus } : fb)
            );
            break;

          case 'session_shared':
            console.log('Session shared:', msg.shareToken);
            break;

          case 'error':
            console.error('Server error:', msg.error);
            break;
        }
      } catch (error) {
        console.error('Failed to parse WS message:', error);
      }
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected');
      setIsConnected(false);
    };

    wsRef.current = ws;
  }, [setMessages, setSessionId, setIsConnected, setActionInstances, setProjectStatus, setFeedbacks]);

  useEffect(() => {
    connect();
    return () => {
      wsRef.current?.close();
    };
  }, [connect]);

  const send = useCallback((data: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  return { send, sessionId };
}
