import { useState } from 'react';
import { sessionIdAtom } from '../atoms/session';
import { useAtomValue } from 'jotai';

export function ShareButton() {
  const sessionId = useAtomValue(sessionIdAtom);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    if (!sessionId) return;
    const res = await fetch(`/api/sessions/${sessionId}/share`, { method: 'POST' });
    const data = await res.json();
    const url = `${window.location.origin}/shared/${data.shareToken}`;
    setShareUrl(url);
  };

  const handleCopy = () => {
    if (shareUrl) {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!sessionId) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {!shareUrl ? (
        <button onClick={handleShare} style={{ fontSize: '12px', padding: '4px 10px', cursor: 'pointer', border: '1px solid #ddd', borderRadius: '4px', background: '#fff' }}>
          分享对话
        </button>
      ) : (
        <>
          <input
            readOnly
            value={shareUrl}
            style={{ fontSize: '11px', width: '200px', padding: '2px 6px', border: '1px solid #ddd', borderRadius: '4px' }}
            onClick={(e) => (e.target as HTMLInputElement).select()}
          />
          <button onClick={handleCopy} style={{ fontSize: '12px', padding: '4px 10px', cursor: 'pointer', border: '1px solid #ddd', borderRadius: '4px', background: '#fff' }}>
            {copied ? '已复制' : '复制'}
          </button>
        </>
      )}
    </div>
  );
}
