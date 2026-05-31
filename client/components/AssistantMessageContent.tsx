import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeHighlighter } from '@ant-design/x';
import ActionButton from './ActionButton';
import type { ActionInstance } from '../atoms/actions';

interface AssistantMessageContentProps {
  content: string;
  actions?: ActionInstance[];
  onExecuteAction?: (instanceId: string) => void;
}

export default function AssistantMessageContent({ content, actions, onExecuteAction }: AssistantMessageContentProps) {
  return (
    <div>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Inline code
          code({ inline, className, children, ...props }: any) {
            if (inline || !className) {
              return (
                <code
                  style={{
                    background: '#f5f5f5',
                    padding: '1px 5px',
                    borderRadius: 4,
                    fontSize: 12,
                    fontFamily: "'SF Mono', 'Fira Code', monospace",
                  }}
                  {...props}
                >
                  {children}
                </code>
              );
            }
            // Block code with language detection
            const lang = className.replace('language-', '');
            return (
              <CodeHighlighter language={lang} header={lang || undefined}>
                {String(children).replace(/\n$/, '')}
              </CodeHighlighter>
            );
          },
          // Pre wrapper for non-fenced code blocks
          pre({ children }: any) {
            return <>{children}</>;
          },
          // Tables with borders
          table({ children }: any) {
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
          th({ children }: any) {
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
          td({ children }: any) {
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
          // Links
          a({ href, children, ...props }: any) {
            return (
              <a
                href={href}
                style={{ color: '#1677ff', textDecoration: 'none' }}
                target="_blank"
                rel="noopener noreferrer"
                {...props}
              >
                {children}
              </a>
            );
          },
          // Lists
          ul({ children }: any) {
            return (
              <ul style={{ paddingLeft: 20, listStyleType: 'disc', lineHeight: 1.8 }}>
                {children}
              </ul>
            );
          },
          ol({ children }: any) {
            return (
              <ol style={{ paddingLeft: 20, lineHeight: 1.8 }}>
                {children}
              </ol>
            );
          },
          // Paragraphs
          p({ children }: any) {
            return <p style={{ margin: '4px 0' }}>{children}</p>;
          },
        }}
      >
        {content}
      </ReactMarkdown>

      {/* Action Buttons */}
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
