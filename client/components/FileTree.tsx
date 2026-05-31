import React from 'react';
import { Tree } from 'antd';
import { FolderOutlined, FileOutlined } from '@ant-design/icons';
import { useAtom, useAtomValue } from 'jotai';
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

function findNodeByPath(nodes: TreeNode[], path: string): TreeNode | undefined {
  for (const node of nodes) {
    if (node.path === path) return node;
    if (node.children.length > 0) {
      const found = findNodeByPath(node.children, path);
      if (found) return found;
    }
  }
  return undefined;
}

interface Props {
  files: string[];
  onFileClick: (path: string) => void;
}

export default function FileTree({ files, onFileClick }: Props) {
  const currentFile = useAtomValue(currentFileAtom);
  const [expandedDirs, setExpandedDirs] = useAtom(expandedDirsAtom);

  const tree = buildTree(files);

  const treeData = tree.map(node => convertNode(node));

  return (
    <Tree
      treeData={treeData}
      selectedKeys={currentFile ? [currentFile] : []}
      expandedKeys={[...expandedDirs]}
      onSelect={(keys) => {
        if (keys.length === 0) return;
        const key = keys[0] as string;
        const node = findNodeByPath(tree, key);
        if (node && !node.isDir) {
          onFileClick(key);
        }
      }}
      onExpand={(keys) => setExpandedDirs(new Set(keys as string[]))}
    />
  );
}

function convertNode(node: TreeNode): import('antd').TreeDataNode {
  return {
    key: node.path,
    title: node.name,
    isLeaf: !node.isDir,
    icon: node.isDir ? <FolderOutlined /> : <FileOutlined />,
    children: node.isDir ? node.children.map(convertNode) : undefined,
  };
}
