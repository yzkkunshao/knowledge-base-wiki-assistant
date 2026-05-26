import { atom } from 'jotai';

export interface ListenerInfo {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  event: string;
}

export interface ListenerLogEntry {
  timestamp: string;
  listenerId: string;
  eventType: string;
  data: string;
  executed: boolean;
  reason?: string;
  actions?: string[];
  executionTimeMs?: number;
  error?: string;
}

export const listenersAtom = atom<ListenerInfo[]>([]);
export const listenerLogsAtom = atom<Record<string, ListenerLogEntry[]>>({});
export const isWatchingAtom = atom(false);
