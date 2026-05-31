import { atom } from 'jotai';

export const currentFileAtom = atom<string | null>(null);
export const currentFileContentAtom = atom<string>('');
export const fileListAtom = atom<string[]>([]);
export const expandedDirsAtom = atom<Set<string>>(new Set<string>());
export const isLoadingFileAtom = atom<boolean>(false);
export const isBinaryFileAtom = atom<boolean>(false);
