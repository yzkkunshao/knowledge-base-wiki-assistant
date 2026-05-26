import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Message } from '../atoms/session';
import ActionButton from './ActionButton';

interface Props {
  message: Message;
  onExecuteAction: (instanceId: string) => void;
}

export default function AssistantMessage({ message, onExecuteAction }: Props) {
  return (
    <div className="assistant-message">
      <div className="message-content">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {message.content}
        </ReactMarkdown>
      </div>

      {/* Action Buttons — dynamically mounted to the message */}
      {message.actions && message.actions.length > 0 && (
        <div className="action-buttons">
          {message.actions.map(action => (
            <ActionButton
              key={action.instanceId}
              action={action}
              onExecute={onExecuteAction}
            />
          ))}
        </div>
      )}
    </div>
  );
}
