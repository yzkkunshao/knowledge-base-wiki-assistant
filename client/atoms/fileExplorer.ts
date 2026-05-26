import { atom } from 'jotai';

export interface Codebase {
  id: string;
  name: string;
  path: string;
  type: string;
}

export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: FileNode[];
}

export const codebasesAtom = atom<Codebase[]>([]);
export const selectedCodebaseAtom = atom<string | null>(null);
export const fileTreeAtom = atom<FileNode[]>([]);
export const selectedFileAtom = atom<string | null>(null);
export const fileContentAtom = atom<string>('');
