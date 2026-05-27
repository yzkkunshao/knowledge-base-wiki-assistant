import React, { useCallback } from 'react';
import { useAtom } from 'jotai';
import { currentFileAtom, expandedDirsAtom } from '../atoms/fileExplorer';

interface TreeNode { name: string; path: string; isDir: boolean; children: TreeNode[]; }

function buildTree(files: string[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const file of files) {
    const parts = file.split('/');
    let current = root;
    for (let i = 0; i < parts.length; i++) {
      const name = parts[i];
      const path = parts.slice(0, i + 1).join('/');
      const isDir = i < parts.length - 1;
      let existing = current.find(n => n.name === name);
      if (!existing) {
        existing = { name, path, isDir, children: [] };
        current.push(existing);
      }
      current = existing.children;
    }
  }
  return root;
}

function TreeNodeItem({ item, depth, onFileClick }: {
  item: TreeNode;
  depth: number;
  onFileClick: (path: string) => void;
}) {
  const [currentFile] = useAtom(currentFileAtom);
  const [expandedDirs, setExpandedDirs] = useAtom(expandedDirsAtom);
  const isExpanded = expandedDirs.has(item.path);

  const toggleDir = useCallback(() => {
    setExpandedDirs((prev: Set<string>) => {
      const next = new Set<string>(prev);
      if (next.has(item.path)) next.delete(item.path);
      else next.add(item.path);
      return next;
    });
  }, [item.path, setExpandedDirs]);

  if (item.isDir) {
    return (
      <div>
        <div className="tree-dir" style={{ paddingLeft: 12 + depth * 16 }} onClick={toggleDir}>
          <span className="tree-arrow">{isExpanded ? '▾' : '▸'}</span>
          <span className="tree-icon">📁</span>
          <span className="tree-name">{item.name}</span>
        </div>
        {isExpanded && item.children.map(child => (
          <TreeNodeItem key={child.path} item={child} depth={depth + 1} onFileClick={onFileClick} />
        ))}
      </div>
    );
  }

  return (
    <div
      className={`tree-file ${currentFile === item.path ? 'active' : ''}`}
      style={{ paddingLeft: 12 + depth * 16 + 16 }}
      onClick={() => onFileClick(item.path)}
    >
      <span className="tree-icon">📄</span>
      <span className="tree-name">{item.name}</span>
    </div>
  );
}

interface Props {
  files: string[];
  onFileClick: (path: string) => void;
}

export default function FileTree({ files, onFileClick }: Props) {
  const tree = buildTree(files);
  return (
    <div className="file-tree">
      {tree.map(item => (
        <TreeNodeItem key={item.path} item={item} depth={0} onFileClick={onFileClick} />
      ))}
    </div>
  );
}
