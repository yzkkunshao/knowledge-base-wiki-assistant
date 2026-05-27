import { atom } from 'jotai';

export interface Feedback {
  id: string;
  project_id: string;
  file_path: string;
  status: 'open' | 'addressed' | 'closed';
  created_at: string;
  updated_at: string;
  content?: string;
}

export const feedbacksAtom = atom<Feedback[]>([]);
export const selectedFeedbackAtom = atom<string | null>(null);
export const showFeedbackFormAtom = atom(false);
