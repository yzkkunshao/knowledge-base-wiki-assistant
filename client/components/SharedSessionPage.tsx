import React, { useEffect, useState } from 'react';
import { Button, Spin, Empty, message } from 'antd';
import { ForkOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { XMarkdown } from '@ant-design/x-markdown';
import { CodeHighlighter } from '@ant-design/x';

interface SharedMessage {
  id: string;
  role: string;
  content: string;
  metadata: string | null;
  createdAt: string;
}

interface SharedData {
  sessionId: string;
  sdkSessionId: string;
  forkedFrom: string | null;
  createdAt: string;
  messages: SharedMessage[];
}

interface Props {
  token: string;
}

const simpleMarkdownComponents = {
  code({ children, block, lang }: any) {
    if (!block) {
      return <code style={{ background: '#f5f5f5', padding: '1px 5px', borderRadius: 4, fontSize: 12 }}>{children}</code>;
    }
    return <CodeHighlighter lang={lang || undefined}>{String(children).replace(/\n$/, '')}</CodeHighlighter>;
  },
  pre({ children }: any) {
    return <>{children}</>;
  },
};

export function SharedSessionPage({ token }: Props) {
  const [data, setData] = useState<SharedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forking, setForking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/shared/${token}`)
      .then(r => {
        if (!r.ok) throw new Error('对话不存在或链接已失效');
        return r.json();
      })
      .then(setData)
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleFork = async () => {
    setForking(true);
    try {
      const res = await fetch(`/api/shared/${token}/fork`, { method: 'POST' });
      if (!res.ok) throw new Error('创建分支对话失败');
      const forkData = await res.json();

      sessionStorage.setItem('fork_context', JSON.stringify({
        sessionId: forkData.newSessionId,
        sdkSessionId: forkData.sdkSessionId,
        messages: forkData.messages,
      }));

      window.location.hash = '#/';
      message.success('已创建分支对话，可以继续聊天');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '操作失败');
    } finally {
      setForking(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Spin size="large" tip="加载对话中..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Empty description={error || '对话不存在'} />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '24px 16px', minHeight: '100vh' }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 24,
        paddingBottom: 16,
        borderBottom: '1px solid #f0f0f0',
      }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
            对话分享
          </h2>
          <span style={{ fontSize: 12, color: '#999' }}>
            创建于 {new Date(data.createdAt).toLocaleString('zh-CN')}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => { window.location.hash = '#/'; }}
          >
            返回首页
          </Button>
          <Button
            type="primary"
            icon={<ForkOutlined />}
            onClick={handleFork}
            loading={forking}
          >
            继续对话
          </Button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {data.messages.map((msg) => (
          <div
            key={msg.id}
            style={{
              display: 'flex',
              justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                maxWidth: '80%',
                padding: '10px 16px',
                borderRadius: 12,
                background: msg.role === 'user' ? '#1677ff' : '#f5f5f5',
                color: msg.role === 'user' ? '#fff' : '#111',
                fontSize: 14,
                lineHeight: 1.6,
              }}
            >
              {msg.role === 'user' ? (
                <div>{msg.content}</div>
              ) : (
                <XMarkdown content={msg.content} components={simpleMarkdownComponents} />
              )}
            </div>
          </div>
        ))}
      </div>

      {data.messages.length === 0 && (
        <Empty description="对话为空" style={{ marginTop: 60 }} />
      )}
    </div>
  );
}
