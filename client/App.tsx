import React, { useEffect, useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { messagesAtom, sessionIdAtom } from './atoms/session';
import { projectStatusAtom } from './atoms/project';
import { feedbacksAtom } from './atoms/feedback';
import { useWebSocket } from './hooks/useWebSocket';
import ThreeColumnLayout from './components/ThreeColumnLayout';
import { ProjectStatusBadge } from './components/ProjectStatusBadge';
import { ShareButton } from './components/ShareButton';
import { FeedbackPanel } from './components/FeedbackPanel';

export default function App() {
  const { send, sessionId } = useWebSocket();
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
  }, [setProjectStatus, setFeedbacks]);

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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 16px', borderBottom: '1px solid #e5e7eb', background: '#fff' }}>
        <ProjectStatusBadge />
        <ShareButton />
      </div>
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div style={{ flex: 1 }}>
          <ThreeColumnLayout
            onSendMessage={handleSendMessage}
            onExecuteAction={handleExecuteAction}
          />
        </div>
        <div style={{ width: '240px', borderLeft: '1px solid #e5e7eb', overflowY: 'auto', background: '#fafafa' }}>
          <FeedbackPanel />
        </div>
      </div>
    </div>
  );
}
