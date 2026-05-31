import { useState } from 'react';
import { Button, Tooltip, Input } from 'antd';
import { ShareAltOutlined, CopyOutlined } from '@ant-design/icons';
import { sessionIdAtom } from '../atoms/session';
import { useAtomValue } from 'jotai';
import { useErrorHandler } from '../hooks/useErrorHandler';

export function ShareButton() {
  const sessionId = useAtomValue(sessionIdAtom);
  const { showError } = useErrorHandler();
  const [loading, setLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/share`, { method: 'POST' });
      if (!res.ok) throw new Error(`分享失败: ${res.status}`);
      const data = await res.json();
      const url = `${window.location.origin}${window.location.pathname}#/shared/${data.shareToken}`;
      setShareUrl(url);
    } catch (err) {
      showError(err instanceof Error ? err.message : '分享失败，请稍后重试', 'api');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = shareUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        showError('复制失败，请手动复制', 'api');
      }
    }
  };

  if (!sessionId) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {!shareUrl ? (
        <Tooltip title="生成分享链接">
          <Button icon={<ShareAltOutlined />} onClick={handleShare} size="small" loading={loading} disabled={loading}>
            分享对话
          </Button>
        </Tooltip>
      ) : (
        <>
          <Input
            readOnly
            value={shareUrl}
            size="small"
            style={{ width: 200 }}
            onClick={(e) => (e.target as HTMLInputElement).select()}
          />
          <Button
            icon={<CopyOutlined />}
            onClick={handleCopy}
            size="small"
            type={copied ? 'primary' : 'default'}
          >
            {copied ? '已复制' : '复制'}
          </Button>
        </>
      )}
    </div>
  );
}
