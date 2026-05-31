import { atom } from 'jotai';

// 从 localStorage 读取用户偏好，默认 'light'
const savedTheme = typeof window !== 'undefined'
  ? (localStorage.getItem('theme-mode') as 'light' | 'dark')
  : 'light';

export const themeModeAtom = atom<'light' | 'dark'>(savedTheme);
