import React, { useMemo } from 'react';
import { Bubble, Sender } from '@ant-design/x';
import { CopyOutlined } from '@ant-design/icons';
import { useAtomValue, useSetAtom } from 'jotai';
import { messagesAtom, isStreamingAtom, isConnectedAtom } from '../atoms/session';
import AssistantMessageContent from './AssistantMessageContent';

function CopyButton({ content }: { content: string }) {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };
  return (
    <span onClick={handleCopy} style={{ cursor: 'pointer', fontSize: '12px', color: copied ? '#52c41a' : '#999' }}>
      {copied ? '已复制' : <CopyOutlined />}
    </span>
  );
}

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
    timestamp: msg.timestamp,
    ...(msg.type === 'assistant' && msg.actions ? { extraInfo: { actions: msg.actions } } : {}),
  })), [messages]);

  const streamingItems = useMemo(() => {
    return items;
  }, [items]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {messages.length === 0 && !isStreaming ? (
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 20px',
          gap: '16px',
        }}>
          <h2 style={{ color: '#111', fontWeight: 600, margin: 0 }}>欢迎使用知识库问答</h2>
          <p style={{ color: '#666', fontSize: '14px', margin: 0 }}>选择以下问题或直接输入你的问题</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', maxWidth: '400px' }}>
            {['项目的技术栈是什么？', '如何启动项目？', '项目结构是怎样的？'].map(q => (
              <button
                key={q}
                onClick={() => onSendMessage(q)}
                style={{
                  padding: '10px 16px',
                  border: '1px solid #e0e0e0',
                  borderRadius: '8px',
                  background: '#fafafa',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontSize: '14px',
                  color: '#333',
                }}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      ) : (
      <Bubble.List
        items={streamingItems}
        autoScroll
        style={{ flex: 1, overflow: 'auto', padding: '12px' }}
        role={{
          ai: {
            placement: 'start' as const,
            variant: 'borderless' as const,
            contentRender: (content: any, info: any) => {
              const time = info?.timestamp ? new Date(info.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
              const isThisStreaming = isStreaming && info?.key === messages[messages.length - 1]?.id;
              return (
                <div style={{ position: 'relative' }}>
                  <AssistantMessageContent
                    content={String(content)}
                    isStreaming={isThisStreaming}
                    actions={info?.extraInfo?.actions}
                    onExecuteAction={onExecuteAction}
                  />
                  <div style={{ position: 'absolute', top: '-4px', right: '0' }}>
                    <CopyButton content={String(content)} />
                  </div>
                  {time && !isThisStreaming && <div style={{ fontSize: '12px', color: '#999', marginTop: '4px', textAlign: 'right' }}>{time}</div>}
                </div>
              );
            },
          },
          user: {
            placement: 'end' as const,
            variant: 'shadow' as const,
            shape: 'round' as const,
            contentRender: (content: any, info: any) => {
              const time = info?.timestamp ? new Date(info.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
              return (
                <div>
                  <div>{String(content)}</div>
                  {time && <div style={{ fontSize: '12px', color: '#999', marginTop: '4px', textAlign: 'right' }}>{time}</div>}
                </div>
              );
            },
          },
        }}
      />
      )}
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
