import React, { useEffect, useCallback } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { fileListAtom, currentFileAtom, currentFileContentAtom, expandedDirsAtom } from '../atoms/fileExplorer';
import FileTree from './FileTree';

export default function FileExplorer() {
  const [files, setFiles] = useAtom(fileListAtom);
  const [currentFile, setCurrentFile] = useAtom(currentFileAtom);
  const setContent = useSetAtom(currentFileContentAtom);
  const setExpandedDirs = useSetAtom(expandedDirsAtom);

  // 加载文件列表
  useEffect(() => {
    fetch('/api/files')
      .then(r => r.json())
      .then((data: string[]) => {
        setFiles(data);
        // 自动展开根目录
        setExpandedDirs((prev: Set<string>) => {
          const next = new Set<string>(prev);
          const rootDirs = new Set<string>();
          for (const f of data) {
            const parts = f.split('/');
            if (parts.length > 1) rootDirs.add(parts[0]);
          }
          rootDirs.forEach(d => next.add(d));
          return next;
        });
      })
      .catch(() => {});
  }, [setFiles, setExpandedDirs]);

  // 点击文件：加载内容
  const handleFileClick = useCallback(async (filePath: string) => {
    setCurrentFile(filePath);
    try {
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(`/api/files/${encodedPath}`);
      const content = await res.text();
      setContent(content);
    } catch {
      setContent('');
    }
  }, [setCurrentFile, setContent]);

  return (
    <div className="file-explorer">
      <div className="explorer-header">文件目录</div>
      {files.length > 0 ? (
        <FileTree files={files} onFileClick={handleFileClick} />
      ) : (
        <p className="empty-state">加载中...</p>
      )}
    </div>
  );
}
