import React from 'react';
import ListenerStatus from './ListenerStatus';

export default function ChatToolbar() {
  return (
    <div className="chat-toolbar">
      <ListenerStatus />
      <button>导出对话</button>
      <button>分享</button>
    </div>
  );
}
