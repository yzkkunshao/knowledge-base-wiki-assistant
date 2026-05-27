import { atom } from 'jotai';

export type ProjectStatus = 'developing' | 'testing' | 'released';

export interface ProjectInfo {
  id: string;
  name: string;
  mount_path: string;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
}

export const projectAtom = atom<ProjectInfo | null>(null);
export const projectStatusAtom = atom<ProjectStatus>('developing');
