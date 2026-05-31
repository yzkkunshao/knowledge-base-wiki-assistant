import { atom } from 'jotai';

export interface AppError {
  message: string;
  type: 'network' | 'ws' | 'api';
  timestamp: number;
}

export const errorAtom = atom<AppError | null>(null);
