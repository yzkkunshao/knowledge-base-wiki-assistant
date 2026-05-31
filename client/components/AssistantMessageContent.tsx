import React, { useRef, useEffect } from 'react';
import { XMarkdown, type ComponentProps } from '@ant-design/x-markdown';
import { CodeHighlighter } from '@ant-design/x';
import ActionButton from './ActionButton';
import MermaidBlock from './MermaidBlock';
import type { ActionInstance } from '../atoms/actions';

interface AssistantMessageContentProps {
  content: string;
  isStreaming?: boolean;
  actions?: ActionInstance[];
  onExecuteAction?: (instanceId: string) => void;
}

const markdownComponents = {
  code({ domNode, children, block, lang, ...props }: ComponentProps) {
    const langStr = lang || '';
    if (langStr === 'mermaid') {
      return <MermaidBlock code={String(children).replace(/\n$/, '')} />;
    }
    if (!block) {
      return (
        <code
          style={{
            background: '#f5f5f5',
            padding: '1px 5px',
            borderRadius: 4,
            fontSize: 12,
            fontFamily: "'SF Mono', 'Fira Code', monospace",
          }}
        >
          {children}
        </code>
      );
    }
    return (
      <CodeHighlighter lang={langStr} header={langStr || undefined}>
        {String(children).replace(/\n$/, '')}
      </CodeHighlighter>
    );
  },
  pre({ children }: ComponentProps) {
    return <>{children}</>;
  },
  table({ children }: ComponentProps) {
    return (
      <table
        style={{
          borderCollapse: 'collapse',
          width: '100%',
          border: '1px solid #f0f0f0',
          fontSize: 13,
        }}
      >
        {children}
      </table>
    );
  },
  th({ children }: ComponentProps) {
    return (
      <th
        style={{
          border: '1px solid #f0f0f0',
          padding: '8px 12px',
          background: '#fafafa',
          textAlign: 'left',
          fontWeight: 600,
        }}
      >
        {children}
      </th>
    );
  },
  td({ children }: ComponentProps) {
    return (
      <td
        style={{
          border: '1px solid #f0f0f0',
          padding: '8px 12px',
        }}
      >
        {children}
      </td>
    );
  },
  a({ domNode, children, ...props }: ComponentProps) {
    const href = (domNode as any)?.attribs?.href;
    return (
      <a
        href={href}
        style={{ color: '#1677ff', textDecoration: 'none' }}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
      </a>
    );
  },
  ul({ children }: ComponentProps) {
    return (
      <ul style={{ paddingLeft: 20, listStyleType: 'disc', lineHeight: 1.8 }}>
        {children}
      </ul>
    );
  },
  ol({ children }: ComponentProps) {
    return (
      <ol style={{ paddingLeft: 20, lineHeight: 1.8 }}>
        {children}
      </ol>
    );
  },
  p({ children }: ComponentProps) {
    return <p style={{ margin: '4px 0' }}>{children}</p>;
  },
};

export default function AssistantMessageContent({ content, isStreaming, actions, onExecuteAction }: AssistantMessageContentProps) {
  const textRef = useRef<HTMLDivElement>(null);

  // During streaming: update DOM directly via ref to avoid React re-renders
  useEffect(() => {
    if (isStreaming && textRef.current) {
      textRef.current.textContent = content;
    }
  }, [content, isStreaming]);

  if (isStreaming) {
    return (
      <div style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', lineHeight: 1.6 }}>
        <div ref={textRef}>{content}</div>
        <span className="typing-cursor">▌</span>
      </div>
    );
  }

  return (
    <div>
      <XMarkdown content={content} components={markdownComponents} />
      {actions && actions.length > 0 && onExecuteAction && (
        <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {actions.map(action => (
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
