import React from 'react';
import { Button } from 'antd';
import type { ActionInstance } from '../atoms/actions';

interface Props {
  action: ActionInstance;
  onExecute: (instanceId: string) => void;
}

export default function ActionButton({ action, onExecute }: Props) {
  const buttonType = action.style === 'danger' ? undefined
    : action.style === 'secondary' ? 'default'
    : 'primary';

  return (
    <Button
      type={buttonType}
      danger={action.style === 'danger'}
      onClick={() => onExecute(action.instanceId)}
      title={action.description}
      size="small"
    >
      {action.label}
    </Button>
  );
}
