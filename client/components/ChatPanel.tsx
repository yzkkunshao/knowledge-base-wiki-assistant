import React from 'react';
import MessageList from './MessageList';
import ChatInput from './ChatInput';
import ChatToolbar from './ChatToolbar';

interface Props {
  onSendMessage: (content: string) => void;
  onExecuteAction: (instanceId: string) => void;
}

export default function ChatPanel({ onSendMessage, onExecuteAction }: Props) {
  return (
    <div className="chat-panel">
      <div className="chat-header">AI 助手</div>
      <MessageList onExecuteAction={onExecuteAction} />
      <ChatInput onSendMessage={onSendMessage} />
      <ChatToolbar />
    </div>
  );
}
