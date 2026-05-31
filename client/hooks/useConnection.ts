import { useEffect, useRef, useState, useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { isConnectedAtom } from '../atoms/session';

const BASE_DELAY = 1000;        // 初始重连延迟 1s
const MAX_DELAY = 30000;          // 最大延迟 30s
const MAX_RECONNECT_ATTEMPTS = 10;

export function useConnection() {
  const wsRef = useRef<WebSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [isReconnectFailed, setIsReconnectFailed] = useState(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptCountRef = useRef(0);
  const mountedRef = useRef(true);
  const setIsConnectedAtom = useSetAtom(isConnectedAtom);

  const calculateDelay = useCallback((attempt: number): number => {
    const delay = BASE_DELAY * Math.pow(2, attempt);
    return Math.min(delay, MAX_DELAY);
  }, []);

  const connect = useCallback(() => {
    wsRef.current?.close();
    reconnectTimerRef.current && clearTimeout(reconnectTimerRef.current);
    
    if (!mountedRef.current) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const ws = new WebSocket(`${protocol}//${host}/ws`);

    ws.onopen = () => {
      if (!mountedRef.current) return;
      console.log('WebSocket connected');
      setIsConnected(true);
      setIsConnectedAtom(true);
      setIsReconnecting(false);
      setIsReconnectFailed(false);
      attemptCountRef.current = 0;
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      console.log('WebSocket disconnected');
      setIsConnected(false);
      setIsConnectedAtom(false);

      if (attemptCountRef.current < MAX_RECONNECT_ATTEMPTS) {
        setIsReconnecting(true);
        const delay = calculateDelay(attemptCountRef.current);
        attemptCountRef.current++;
        console.log(`Reconnecting in ${delay}ms (attempt ${attemptCountRef.current}/${MAX_RECONNECT_ATTEMPTS})`);
        reconnectTimerRef.current = setTimeout(() => {
          if (mountedRef.current) connect();
        }, delay);
      } else {
        setIsReconnecting(false);
        setIsReconnectFailed(true);
        console.log('Max reconnection attempts reached');
      }
    };

    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };

    wsRef.current = ws;
  }, [setIsConnectedAtom, calculateDelay]);

  const reconnect = useCallback(() => {
    attemptCountRef.current = 0;
    setIsReconnectFailed(false);
    connect();
  }, [connect]);

  useEffect(() => {
    mountedRef.current = true;
    connect();
    return () => {
      mountedRef.current = false;
      reconnectTimerRef.current && clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [connect]);

  return { ws: wsRef, isConnected, isReconnecting, isReconnectFailed, reconnect };
}
