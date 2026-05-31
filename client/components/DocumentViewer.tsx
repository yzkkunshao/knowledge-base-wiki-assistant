import React from 'react';
import { useAtomValue } from 'jotai';
import { CodeHighlighter } from '@ant-design/x';
import { Empty, Space, Spin } from 'antd';
import { FileOutlined } from '@ant-design/icons';
import { currentFileAtom, currentFileContentAtom, isLoadingFileAtom, isBinaryFileAtom } from '../atoms/fileExplorer';

const EXTENSION_LANG_MAP: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.py': 'python',
  '.json': 'json',
  '.md': 'markdown',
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
  const fileName = currentFile.split('/').pop() || currentFile;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CodeHighlighter lang={lang} header={(
        <Space>
          <FileOutlined />
          <span>{currentFile}</span>
        </Space>
      )}>
        {content || ''}
      </CodeHighlighter>
    </div>
  );
}
