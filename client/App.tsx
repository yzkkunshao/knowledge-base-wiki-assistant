import React, { useEffect, useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { selectedCodebaseAtom } from './atoms/fileExplorer';
import { messagesAtom } from './atoms/session';
import { useWebSocket } from './hooks/useWebSocket';
import ThreeColumnLayout from './components/ThreeColumnLayout';

export default function App() {
  const { send, sessionId } = useWebSocket();
  const setSelectedCodebase = useSetAtom(selectedCodebaseAtom);
  const setMessages = useSetAtom(messagesAtom);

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
    <ThreeColumnLayout
      onSendMessage={handleSendMessage}
      onExecuteAction={handleExecuteAction}
      onSelectFile={handleSelectFile}
      onSelectCodebase={handleSelectCodebase}
    />
  );
}
