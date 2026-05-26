import React, { useEffect } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { codebasesAtom, selectedCodebaseAtom, fileTreeAtom } from '../atoms/fileExplorer';
import FileTree from './FileTree';

interface Props {
  onSelectFile: (codebaseId: string, filePath: string) => void;
  onSelectCodebase: (codebaseId: string) => void;
}

export default function FileExplorer({ onSelectFile, onSelectCodebase }: Props) {
  const codebases = useAtomValue(codebasesAtom);
  const [selectedCodebase, setSelectedCodebase] = useAtom(selectedCodebaseAtom);
  const fileTree = useAtomValue(fileTreeAtom);

  const handleCodebaseChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    setSelectedCodebase(id);
    onSelectCodebase(id);
  };

  return (
    <div className="file-explorer">
      <div className="explorer-header">文件目录</div>
      <select
        className="codebase-select"
        value={selectedCodebase || ''}
        onChange={handleCodebaseChange}
      >
        <option value="">选择项目...</option>
        {codebases.map(cb => (
          <option key={cb.id} value={cb.id}>{cb.name}</option>
        ))}
      </select>
      <div className="file-tree-container">
        {fileTree.length > 0 ? (
          <FileTree
            nodes={fileTree}
            codebaseId={selectedCodebase || ''}
            onSelectFile={onSelectFile}
          />
        ) : (
          <p className="empty-state">选择 codebase 查看文件</p>
        )}
      </div>
    </div>
  );
}
