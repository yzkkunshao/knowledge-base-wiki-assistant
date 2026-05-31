import { useRef, useState, useEffect, useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { errorAtom } from '../atoms/error';

const MAX_QUEUE_SIZE = 50;

interface PendingMessage {
  data: any;
  timestamp: number;
}

export function useSendQueue(
  getWs: () => React.RefObject<WebSocket | null>,
  isConnected: boolean
) {
  const [pendingCount, setPendingCount] = useState(0);
  const queueRef = useRef<PendingMessage[]>([]);
  const setShowError = useSetAtom(errorAtom);

  const send = useCallback((data: any): boolean => {
    const ws = getWs().current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
      return true;
    }

    if (queueRef.current.length >= MAX_QUEUE_SIZE) {
      queueRef.current.shift();
      setShowError({
        message: '消息队列已满，最早的消息已丢弃',
        type: 'ws',
        timestamp: Date.now(),
      });
    }

    queueRef.current.push({ data, timestamp: Date.now() });
    setPendingCount(queueRef.current.length);
    console.log(`Message queued (${queueRef.current.length} pending)`);
    return false;
  }, [getWs, isConnected, setShowError]);

  useEffect(() => {
    if (isConnected && queueRef.current.length > 0) {
      console.log(`Flushing ${queueRef.current.length} queued messages`);
      const ws = getWs().current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        for (const msg of queueRef.current) {
          try {
            ws.send(JSON.stringify(msg.data));
          } catch (e) {
            console.error('Failed to send queued message:', e);
          }
        }
        queueRef.current = [];
        setPendingCount(0);
      }
    }
  }, [isConnected, getWs]);

  return { send, pendingCount };
}
