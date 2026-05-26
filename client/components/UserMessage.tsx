import React from 'react';
import type { Message } from '../atoms/session';

interface Props { message: Message; }

export default function UserMessage({ message }: Props) {
  return (
    <div className="user-message">
      <div className="message-content">{message.content}</div>
    </div>
  );
}
