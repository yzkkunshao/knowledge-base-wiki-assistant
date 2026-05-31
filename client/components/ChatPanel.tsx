import React, { useMemo } from 'react';
import { Bubble, Sender } from '@ant-design/x';
import { useAtomValue, useSetAtom } from 'jotai';
import { messagesAtom, isStreamingAtom, isConnectedAtom } from '../atoms/session';
import AssistantMessageContent from './AssistantMessageContent';

interface Props {
  onSendMessage: (content: string) => void;
  onExecuteAction: (instanceId: string) => void;
}

export default function ChatPanel({ onSendMessage, onExecuteAction }: Props) {
  const messages = useAtomValue(messagesAtom);
  const isStreaming = useAtomValue(isStreamingAtom);
  const isConnected = useAtomValue(isConnectedAtom);
  const setMessages = useSetAtom(messagesAtom);

  const items = useMemo(() => messages.map(msg => ({
    key: msg.id,
    role: msg.type === 'user' ? 'user' : 'ai',
    content: msg.content,
    // pass actions through extraInfo for AI messages
    ...(msg.type === 'assistant' && msg.actions ? { extraInfo: { actions: msg.actions } } : {}),
  })), [messages]);

  const streamingItems = useMemo(() => {
    if (!isStreaming) return items;
    return [...items, { key: 'loading', role: 'ai', loading: true, content: '' }];
  }, [items, isStreaming]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Bubble.List
        items={streamingItems}
        autoScroll
        style={{ flex: 1, overflow: 'auto', padding: '12px' }}
        roles={{
          ai: {
            placement: 'start' as const,
            variant: 'borderless' as const,
            contentRender: (content: any, info: any) => {
              return (
                <AssistantMessageContent
                  content={String(content)}
                  actions={info?.extraInfo?.actions}
                  onExecuteAction={onExecuteAction}
                />
              );
            },
          },
          user: {
            placement: 'end' as const,
            variant: 'shadow' as const,
            shape: 'round' as const,
          },
        }}
      />
      <Sender
        placeholder={isConnected ? '输入问题...' : '等待连接...'}
        loading={isStreaming}
        disabled={!isConnected}
        onSubmit={(msg) => {
          const trimmed = msg.trim();
          if (!trimmed) return;
          setMessages(prev => [...prev, {
            id: `client_${Date.now()}_${Math.random().toString(36).slice(2)}`,
            type: 'user' as const,
            content: trimmed,
            timestamp: new Date().toISOString(),
          }]);
          onSendMessage(trimmed);
        }}
        style={{ borderTop: '1px solid #f0f0f0', background: '#fff' }}
      />
    </div>
  );
}
