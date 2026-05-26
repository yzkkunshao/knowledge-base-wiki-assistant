import React from 'react';
import { useAtomValue } from 'jotai';
import { messagesAtom } from '../atoms/session';
import UserMessage from './UserMessage';
import AssistantMessage from './AssistantMessage';

interface Props {
  onExecuteAction: (instanceId: string) => void;
}

export default function MessageList({ onExecuteAction }: Props) {
  const messages = useAtomValue(messagesAtom);

  return (
    <div className="message-list">
      {messages.map(msg => (
        msg.type === 'user' ? (
          <UserMessage key={msg.id} message={msg} />
        ) : msg.type === 'assistant' ? (
          <AssistantMessage key={msg.id} message={msg} onExecuteAction={onExecuteAction} />
        ) : (
          <div key={msg.id} className="system-message">{msg.content}</div>
        )
      ))}
    </div>
  );
}
