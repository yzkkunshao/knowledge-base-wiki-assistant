import React from 'react';
import { useAtomValue } from 'jotai';
import { CodeHighlighter } from '@ant-design/x';
import { XMarkdown, type ComponentProps } from '@ant-design/x-markdown';
import { Empty, Space, Spin } from 'antd';
import { FileOutlined } from '@ant-design/icons';
import { currentFileAtom, currentFileContentAtom, isLoadingFileAtom, isBinaryFileAtom } from '../atoms/fileExplorer';
import MermaidBlock from './MermaidBlock';

const EXTENSION_LANG_MAP: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.py': 'python',
  '.json': 'json',
  '.css': 'css',
  '.scss': 'css',
  '.html': 'html',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.sh': 'bash',
  '.bash': 'bash',
  '.sql': 'sql',
  '.go': 'go',
  '.rs': 'rust',
};

function getLanguageFromPath(filePath: string): string {
  const idx = filePath.lastIndexOf('.');
  if (idx === -1) return 'text';
  const ext = filePath.slice(idx).toLowerCase();
  return EXTENSION_LANG_MAP[ext] || 'text';
}

function isMarkdownFile(filePath: string): boolean {
  return filePath.toLowerCase().endsWith('.md');
}

const markdownComponents = {
  code({ children, block, lang }: ComponentProps) {
    const langStr = lang || '';
    if (langStr === 'mermaid') {
      return <MermaidBlock code={String(children).replace(/\n$/, '')} />;
    }
    if (!block) {
      return (
        <code style={{
          background: '#f5f5f5',
          padding: '1px 5px',
          borderRadius: 4,
          fontSize: 12,
          fontFamily: "'SF Mono', 'Fira Code', monospace",
        }}>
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
      <table style={{
        borderCollapse: 'collapse',
        width: '100%',
        border: '1px solid #f0f0f0',
        fontSize: 13,
      }}>
        {children}
      </table>
    );
  },
  th({ children }: ComponentProps) {
    return (
      <th style={{
        border: '1px solid #f0f0f0',
        padding: '8px 12px',
        background: '#fafafa',
        textAlign: 'left',
        fontWeight: 600,
      }}>
        {children}
      </th>
    );
  },
  td({ children }: ComponentProps) {
    return (
      <td style={{
        border: '1px solid #f0f0f0',
        padding: '8px 12px',
      }}>
        {children}
      </td>
    );
  },
  a({ domNode, children }: ComponentProps) {
    const href = (domNode as any)?.attribs?.href;
    return (
      <a href={href} style={{ color: '#1677ff', textDecoration: 'none' }} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  ul({ children }: ComponentProps) {
    return <ul style={{ paddingLeft: 20, listStyleType: 'disc', lineHeight: 1.8 }}>{children}</ul>;
  },
  ol({ children }: ComponentProps) {
    return <ol style={{ paddingLeft: 20, lineHeight: 1.8 }}>{children}</ol>;
  },
  p({ children }: ComponentProps) {
    return <p style={{ margin: '4px 0' }}>{children}</p>;
  },
};

export default function DocumentViewer() {
  const currentFile = useAtomValue(currentFileAtom);
  const content = useAtomValue(currentFileContentAtom);
  const isLoadingFile = useAtomValue(isLoadingFileAtom);
  const isBinary = useAtomValue(isBinaryFileAtom);

  if (!currentFile) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <Empty description="点击左侧文件查看内容" />
      </div>
    );
  }

  if (isBinary) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <Empty description="此文件类型不支持预览" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      </div>
    );
  }

  if (isLoadingFile) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <Spin tip="加载中..." />
      </div>
    );
  }

  const lang = getLanguageFromPath(currentFile);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{
        padding: '8px 16px',
        borderBottom: '1px solid #f0f0f0',
        fontSize: 13,
        color: '#666',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexShrink: 0,
      }}>
        <FileOutlined />
        <span>{currentFile}</span>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: isMarkdownFile(currentFile) ? '16px 24px' : 0 }}>
        {isMarkdownFile(currentFile) ? (
          <XMarkdown content={content || ''} components={markdownComponents} />
        ) : (
          <CodeHighlighter lang={lang}>
            {content || ''}
          </CodeHighlighter>
        )}
      </div>
    </div>
  );
}
