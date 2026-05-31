import React, { useEffect, useCallback, useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { Typography, Spin, Input } from 'antd';
import { fileListAtom, currentFileAtom, currentFileContentAtom, expandedDirsAtom, isLoadingFileAtom, isBinaryFileAtom } from '../atoms/fileExplorer';
import FileTree from './FileTree';

export default function FileExplorer() {
  const [files, setFiles] = useAtom(fileListAtom);
  const [currentFile, setCurrentFile] = useAtom(currentFileAtom);
  const setContent = useSetAtom(currentFileContentAtom);
  const setIsLoadingFile = useSetAtom(isLoadingFileAtom);
  const setIsBinaryFile = useSetAtom(isBinaryFileAtom);
  const setExpandedDirs = useSetAtom(expandedDirsAtom);
  const [searchText, setSearchText] = useState('');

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

  // 搜索时自动展开匹配的目录
  useEffect(() => {
    if (searchText) {
      const lowerSearch = searchText.toLowerCase();
      const matchedDirs = new Set<string>();
      for (const f of files) {
        if (f.toLowerCase().includes(lowerSearch)) {
          const parts = f.split('/');
          // 将匹配文件的所有父目录加入展开列表
          for (let i = 1; i < parts.length; i++) {
            matchedDirs.add(parts.slice(0, i).join('/'));
          }
        }
      }
      setExpandedDirs(prev => {
        const next = new Set(prev);
        matchedDirs.forEach(d => next.add(d));
        return next;
      });
    }
  }, [searchText, files, setExpandedDirs]);

  const filteredFiles = searchText
    ? files.filter(f => f.toLowerCase().includes(searchText.toLowerCase()))
    : files;

  // 点击文件：加载内容
  const handleFileClick = useCallback(async (filePath: string) => {
    // 检查二进制文件
    const ext = '.' + filePath.split('.').pop()?.toLowerCase();
    const BINARY_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.bmp', '.webp', '.woff', '.woff2', '.ttf', '.eot', '.zip', '.gz', '.tar', '.mp3', '.mp4', '.wav', '.avi', '.mov', '.pdf', '.exe', '.dll', '.bin', '.dat'];
    const isBinary = BINARY_EXTENSIONS.includes(ext);

    setCurrentFile(filePath);
    setIsBinaryFile(isBinary);

    if (isBinary) {
      setContent('');
      setIsLoadingFile(false);
      return;
    }

    setIsLoadingFile(true);
    setContent('');
    try {
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(`/api/files/${encodedPath}`);
      const content = await res.text();
      setContent(content);
    } catch {
      setContent('');
    } finally {
      setIsLoadingFile(false);
    }
  }, [setCurrentFile, setContent, setIsLoadingFile, setIsBinaryFile]);

  return (
    <div>
      <Typography.Title level={5} style={{ margin: '8px 12px', fontSize: 13 }}>文件目录</Typography.Title>
      <div style={{ padding: '0 12px 8px' }}>
        <Input.Search
          placeholder="搜索文件..."
          allowClear
          size="small"
          value={searchText}
          onChange={e => setSearchText(e.target.value)}
        />
      </div>
      {filteredFiles.length > 0 ? (
        <FileTree files={filteredFiles} onFileClick={handleFileClick} />
      ) : (
        <div style={{ textAlign: 'center', padding: 20 }}><Spin tip="加载中..." /></div>
      )}
    </div>
  );
}
