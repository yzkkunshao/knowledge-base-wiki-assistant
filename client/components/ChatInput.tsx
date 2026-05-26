import React, { useState } from 'react';

interface Props { onSendMessage: (content: string) => void; }

export default function ChatInput({ onSendMessage }: Props) {
  const [input, setInput] = useState('');

  const handleSend = () => {
    if (!input.trim()) return;
    onSendMessage(input.trim());
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="chat-input">
      <textarea
        value={input}
        onChange={e => setInput(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="输入问题..."
        rows={3}
      />
      <button onClick={handleSend}>▶</button>
    </div>
  );
}
