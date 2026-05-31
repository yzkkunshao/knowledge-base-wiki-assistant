import { useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { errorAtom } from '../atoms/error';

export function useErrorHandler() {
  const setError = useSetAtom(errorAtom);

  const showError = useCallback((msg: string, type: 'network' | 'ws' | 'api' = 'api') => {
    setError({ message: msg, type, timestamp: Date.now() });
  }, [setError]);

  const clearError = useCallback(() => {
    setError(null);
  }, [setError]);

  return { showError, clearError };
}
