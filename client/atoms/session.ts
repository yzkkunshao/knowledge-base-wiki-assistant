import { atom } from 'jotai';

export interface Message {
  id: string;
  type: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  actions?: ActionInstance[];
}

export interface ActionInstance {
  instanceId: string;
  templateId: string;
  label: string;
  description?: string;
  params: Record<string, any>;
  style?: 'primary' | 'secondary' | 'danger';
  sessionId: string;
  createdAt: string;
}

export const messagesAtom = atom<Message[]>([]);
export const isStreamingAtom = atom(false);
export const sessionIdAtom = atom<string | null>(null);
export const isConnectedAtom = atom(false);
