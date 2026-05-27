import React, { useEffect, useCallback } from 'react';
import { useSetAtom, useAtomValue } from 'jotai';
import { selectedCodebaseAtom } from './atoms/fileExplorer';
import { messagesAtom, sessionIdAtom } from './atoms/session';
import { projectStatusAtom } from './atoms/project';
import { feedbacksAtom } from './atoms/feedback';
import { useWebSocket } from './hooks/useWebSocket';
import ThreeColumnLayout from './components/ThreeColumnLayout';
import { ProjectStatusBadge } from './components/ProjectStatusBadge';
import { ShareButton } from './components/ShareButton';

export default function App() {
  const { send, sessionId } = useWebSocket();
  const setSelectedCodebase = useSetAtom(selectedCodebaseAtom);
  const setMessages = useSetAtom(messagesAtom);
  const setProjectStatus = useSetAtom(projectStatusAtom);
  const setFeedbacks = useSetAtom(feedbacksAtom);

  // 加载项目信息
  useEffect(() => {
    fetch('/api/project')
      .then(r => r.json())
      .then(data => {
        if (data.status) setProjectStatus(data.status as any);
      })
      .catch(() => {});

    fetch('/api/feedbacks')
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data)) setFeedbacks(data);
      })
      .catch(() => {});
  }, []);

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

  const handleSelectFile = useCallback((codebaseId: string, filePath: string) => {
    send({
      type: 'get_file_content',
      codebaseId,
      filePath,
    });
  }, [send]);

  const handleSelectCodebase = useCallback((codebaseId: string) => {
    setSelectedCodebase(codebaseId);
    send({
      type: 'get_file_tree',
      codebaseId,
    });
  }, [send, setSelectedCodebase]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 16px', borderBottom: '1px solid #e5e7eb', background: '#fff' }}>
        <ProjectStatusBadge />
        <ShareButton />
      </div>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        <ThreeColumnLayout
          onSendMessage={handleSendMessage}
          onExecuteAction={handleExecuteAction}
          onSelectFile={handleSelectFile}
          onSelectCodebase={handleSelectCodebase}
        />
      </div>
    </div>
  );
}
