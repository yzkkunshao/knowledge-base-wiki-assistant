import React from 'react';
import { useAtomValue } from 'jotai';
import { fileContentAtom, selectedFileAtom } from '../atoms/fileExplorer';

export default function DocumentViewer() {
  const content = useAtomValue(fileContentAtom);
  const selectedFile = useAtomValue(selectedFileAtom);

  return (
    <div className="document-viewer">
      {selectedFile ? (
        <>
          <div className="doc-header">📄 {selectedFile}</div>
          <pre className="doc-content">{content || '(empty file)'}</pre>
        </>
      ) : (
        <div className="empty-state">
          <p>选择左侧文件查看内容</p>
          <p className="hint">纯文本展示，保留原始 Markdown 符号</p>
        </div>
      )}
    </div>
  );
}
