import React, { useEffect, useCallback, useState } from 'react';
import { useSetAtom, useAtomValue } from 'jotai';
import { messagesAtom, type Message } from './atoms/session';
import { projectStatusAtom } from './atoms/project';
import { themeModeAtom } from './atoms/theme';
import { useWebSocket } from './hooks/useWebSocket';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import FileExplorer from './components/FileExplorer';
import DocumentViewer from './components/DocumentViewer';
import ChatPanel from './components/ChatPanel';
import ResizeHandle from './components/ResizeHandle';
import { ProjectStatusBadge } from './components/ProjectStatusBadge';
import { ShareButton } from './components/ShareButton';
import ListenerStatus from './components/ListenerStatus';
import ErrorToast from './components/ErrorToast';
import { StarFilled } from '@ant-design/icons';

export default function App() {
  const { send, sessionId } = useWebSocket();
  const setMessages = useSetAtom(messagesAtom);
  const setProjectStatus = useSetAtom(projectStatusAtom);
  const setThemeMode = useSetAtom(themeModeAtom);
  const themeMode = useAtomValue(themeModeAtom);
  const [showSidebar, setShowSidebar] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(220);
  useKeyboardShortcuts();

  useEffect(() => {
    fetch('/api/project')
      .then(r => r.json())
      .then(data => {
        if (data.status) setProjectStatus(data.status as any);
      })
      .catch(() => {});
  }, [setProjectStatus]);

  useEffect(() => {
    const forkContext = sessionStorage.getItem('fork_context');
    if (forkContext) {
      sessionStorage.removeItem('fork_context');
      try {
        const { messages: forkMessages } = JSON.parse(forkContext);
        const loadedMessages: Message[] = forkMessages.map((m: any) => ({
          id: m.id,
          type: m.role === 'user' ? 'user' as const : m.role === 'assistant' ? 'assistant' as const : 'system' as const,
          content: m.content,
          timestamp: m.createdAt,
        }));
        setMessages(loadedMessages);
      } catch (e) {
        console.error('Failed to load fork context:', e);
      }
    }
  }, [setMessages]);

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
        <button className="sidebar-toggle" onClick={() => setShowSidebar(prev => !prev)} aria-label="切换文件目录">☰</button>
        <div style={{ flex: 1 }} />
        <button
          onClick={() => {
            const next = themeMode === 'dark' ? 'light' : 'dark';
            localStorage.setItem('theme-mode', next);
            setThemeMode(next);
          }}
          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px' }}
          aria-label="切换主题"
        >
          {themeMode === 'dark' ? '☀️' : '🌙'}
        </button>
        <ProjectStatusBadge />
        <ListenerStatus />
        <ShareButton />
      </div>

      <div className="layout-container">
        <div className={`sidebar-panel${showSidebar ? ' open' : ''}`} style={{ width: sidebarWidth }}>
          <FileExplorer />
        </div>
        {showSidebar && <div className="sidebar-overlay" onClick={() => setShowSidebar(false)} />}
        <ResizeHandle onResize={setSidebarWidth} />
        <div className="document-panel">
          <DocumentViewer />
        </div>
        <div className="chat-panel">
          <ChatPanel onSendMessage={handleSendMessage} onExecuteAction={handleExecuteAction} />
        </div>
      </div>
    </div>
  );
}
