import React from 'react';
import { useAtomValue } from 'jotai';
import { currentFileAtom, currentFileContentAtom } from '../atoms/fileExplorer';

export default function DocumentViewer() {
  const currentFile = useAtomValue(currentFileAtom);
  const content = useAtomValue(currentFileContentAtom);

  return (
    <div className="document-viewer">
      {currentFile ? (
        <>
          <div className="doc-header">📄 {currentFile}</div>
          <pre className="doc-content">{content || '(empty file)'}</pre>
        </>
      ) : (
        <div className="empty-state">
          <p>点击左侧文件查看内容</p>
          <p className="hint">纯文本展示，保留原始 Markdown 符号</p>
        </div>
      )}
    </div>
  );
}
