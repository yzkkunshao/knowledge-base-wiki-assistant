import { atom } from 'jotai';
import { ActionInstance } from './actions';

export interface Message {
  id: string;
  type: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  actions?: ActionInstance[];
}

export const messagesAtom = atom<Message[]>([]);
export const isStreamingAtom = atom(false);
export const sessionIdAtom = atom<string | null>(null);
export const isConnectedAtom = atom(false);
