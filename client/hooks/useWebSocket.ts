import { useEffect } from 'react';
import { useConnection } from './useConnection';
import { useMessageStream } from './useMessageStream';
import { useSendQueue } from './useSendQueue';

export function useWebSocket() {
  const { ws, isConnected, isReconnecting, isReconnectFailed, reconnect } = useConnection();
  const { handleMessage, sessionId } = useMessageStream();
  const { send, pendingCount } = useSendQueue(() => ws, isConnected);

  // 绑定消息处理器到 WebSocket
  useEffect(() => {
    const wsInstance = ws.current;
    if (!wsInstance) return;

    wsInstance.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleMessage(msg);
      } catch (error) {
        console.error('Failed to parse WS message:', error);
      }
    };
  }, [ws, handleMessage]);

  return { send, sessionId, isConnected, isReconnecting, pendingCount, reconnect };
}
