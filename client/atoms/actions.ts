import { atom } from 'jotai';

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

export const actionInstancesAtom = atom<ActionInstance[]>([]);
