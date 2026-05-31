import React, { useEffect, useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { messagesAtom } from './atoms/session';
import { projectStatusAtom } from './atoms/project';
import { useWebSocket } from './hooks/useWebSocket';
import FileExplorer from './components/FileExplorer';
import DocumentViewer from './components/DocumentViewer';
import ChatPanel from './components/ChatPanel';
import { ProjectStatusBadge } from './components/ProjectStatusBadge';
import { ShareButton } from './components/ShareButton';
import ListenerStatus from './components/ListenerStatus';
import ErrorToast from './components/ErrorToast';
import { StarFilled } from '@ant-design/icons';

export default function App() {
  const { send, sessionId } = useWebSocket();
  const setMessages = useSetAtom(messagesAtom);
  const setProjectStatus = useSetAtom(projectStatusAtom);

  useEffect(() => {
    fetch('/api/project')
      .then(r => r.json())
      .then(data => {
        if (data.status) setProjectStatus(data.status as any);
      })
      .catch(() => {});
  }, [setProjectStatus]);

  const handleSendMessage = useCallback((content: string) => {
    send({
      type: 'chat',
      content,
      sessionId: sessionId || undefined,
    });
  }, [send, sessionId]);

  const handleExecuteAction = useCallback((instanceId: string) => {
    send({
      type: 'execute_action',
      instanceId,
      sessionId: sessionId || undefined,
    });
  }, [send, sessionId]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <ErrorToast />
      {/* 单一 Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '0 16px',
        height: '48px',
        borderBottom: '1px solid #f0f0f0',
        background: '#fff',
        flexShrink: 0,
      }}>
        <span style={{ fontWeight: 700, fontSize: '15px', color: '#111' }}>
          <StarFilled style={{ color: '#1677ff', marginRight: 6 }} />
          知识库问答
        </span>
        <div style={{ flex: 1 }} />
        <ProjectStatusBadge />
        <ListenerStatus />
        <ShareButton />
      </div>

      {/* 三栏布局 */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <div style={{ width: 220, borderRight: '1px solid #f0f0f0', overflowY: 'auto', flexShrink: 0 }}>
          <FileExplorer />
        </div>
        <div style={{ flex: 1, borderRight: '1px solid #f0f0f0', overflow: 'hidden' }}>
          <DocumentViewer />
        </div>
        <div style={{ flex: '1 1 480px', minWidth: 400, overflow: 'hidden' }}>
          <ChatPanel onSendMessage={handleSendMessage} onExecuteAction={handleExecuteAction} />
        </div>
      </div>
    </div>
  );
}
