import React from 'react';
import type { ActionInstance } from '../atoms/actions';

interface Props {
  action: ActionInstance;
  onExecute: (instanceId: string) => void;
}

export default function ActionButton({ action, onExecute }: Props) {
  const styleClass = action.style === 'danger' ? 'btn-danger'
    : action.style === 'secondary' ? 'btn-secondary'
    : 'btn-primary';

  return (
    <button
      className={`action-btn ${styleClass}`}
      onClick={() => onExecute(action.instanceId)}
      title={action.description}
    >
      {action.label}
    </button>
  );
}
