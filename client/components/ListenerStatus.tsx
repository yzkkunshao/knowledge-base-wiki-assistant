import React from 'react';
import { useAtomValue } from 'jotai';
import { listenersAtom, isWatchingAtom } from '../atoms/listeners';

export default function ListenerStatus() {
  const listeners = useAtomValue(listenersAtom);
  const isWatching = useAtomValue(isWatchingAtom);
  const activeCount = listeners.filter(l => l.enabled).length;

  return (
    <span className="listener-status" title={`${activeCount}/${listeners.length} listeners active`}>
      <span className={`status-dot ${isWatching ? 'active' : 'idle'}`} />
      {activeCount > 0
        ? `Listeners: ${activeCount} active`
        : 'No listeners'}
    </span>
  );
}
