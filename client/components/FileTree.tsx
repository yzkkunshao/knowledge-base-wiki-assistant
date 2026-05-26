import React from 'react';
import type { FileNode } from '../atoms/fileExplorer';

interface Props {
  nodes: FileNode[];
  codebaseId: string;
  onSelectFile: (codebaseId: string, filePath: string) => void;
  level?: number;
}

export default function FileTree({ nodes, codebaseId, onSelectFile, level = 0 }: Props) {
  return (
    <ul className="file-tree" style={{ paddingLeft: level * 16 }}>
      {nodes.map(node => (
        <li key={node.path} className={`tree-item ${node.type}`}>
          {node.type === 'directory' ? (
            <>
              <span className="tree-icon">📁</span>
              <span className="tree-name">{node.name}</span>
              {node.children && (
                <FileTree
                  nodes={node.children}
                  codebaseId={codebaseId}
                  onSelectFile={onSelectFile}
                  level={level + 1}
                />
              )}
            </>
          ) : (
            <button
              className="tree-file-btn"
              onClick={() => onSelectFile(codebaseId, node.path)}
            >
              <span className="tree-icon">📄</span>
              <span className="tree-name">{node.name}</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
