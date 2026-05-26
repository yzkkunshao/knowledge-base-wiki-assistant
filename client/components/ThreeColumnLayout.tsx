import React from 'react';
import FileExplorer from './FileExplorer';
import DocumentViewer from './DocumentViewer';
import ChatPanel from './ChatPanel';

interface Props {
  onSendMessage: (content: string) => void;
  onExecuteAction: (instanceId: string) => void;
  onSelectFile: (codebaseId: string, filePath: string) => void;
  onSelectCodebase: (codebaseId: string) => void;
}

export default function ThreeColumnLayout({ onSendMessage, onExecuteAction, onSelectFile, onSelectCodebase }: Props) {
  return (
    <div className="app-container">
      <header className="app-header">
        <span className="app-title">知识库问答助手</span>
        <span className="app-status">● Online</span>
      </header>
      <div className="three-column">
        <div className="column column-left">
          <FileExplorer onSelectFile={onSelectFile} onSelectCodebase={onSelectCodebase} />
        </div>
        <div className="column column-middle">
          <DocumentViewer />
        </div>
        <div className="column column-right">
          <ChatPanel onSendMessage={onSendMessage} onExecuteAction={onExecuteAction} />
        </div>
      </div>
      <footer className="app-footer">
        <button className="btn-submit-suggestion">提交建议</button>
      </footer>
    </div>
  );
}
