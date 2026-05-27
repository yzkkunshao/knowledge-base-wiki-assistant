import { useAtomValue, useSetAtom } from 'jotai';
import { feedbacksAtom, showFeedbackFormAtom } from '../atoms/feedback';
import { useState } from 'react';

const statusLabels: Record<string, string> = {
  open: '待处理',
  addressed: '已回应',
  closed: '已关闭',
};

export function FeedbackPanel() {
  const feedbacks = useAtomValue(feedbacksAtom);
  const setShowForm = useSetAtom(showFeedbackFormAtom);
  const [newContent, setNewContent] = useState('');
  const [showForm, setShowFormLocal] = useState(false);

  const handleSubmit = async () => {
    if (!newContent.trim()) return;
    await fetch('/api/feedbacks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: newContent }),
    });
    setNewContent('');
    setShowFormLocal(false);
    setShowForm(false);
  };

  return (
    <div style={{ padding: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '14px' }}>反馈建议</h3>
        <button
          onClick={() => setShowFormLocal(!showForm)}
          style={{ padding: '4px 12px', fontSize: '12px', cursor: 'pointer', border: '1px solid #ddd', borderRadius: '4px', background: '#fff' }}
        >
          + 新建
        </button>
      </div>

      {showForm && (
        <div style={{ marginBottom: '12px' }}>
          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="输入反馈内容..."
            style={{ width: '100%', height: '80px', padding: '8px', fontSize: '13px', border: '1px solid #ddd', borderRadius: '4px', resize: 'vertical', boxSizing: 'border-box' }}
          />
          <button
            onClick={handleSubmit}
            style={{ marginTop: '4px', padding: '6px 16px', fontSize: '12px', cursor: 'pointer', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '4px' }}
          >
            提交
          </button>
        </div>
      )}

      {feedbacks.length === 0 && !showForm && (
        <p style={{ color: '#999', fontSize: '13px' }}>暂无反馈</p>
      )}

      {feedbacks.map((fb) => (
        <div
          key={fb.id}
          style={{
            padding: '8px',
            marginBottom: '8px',
            border: '1px solid #e5e7eb',
            borderRadius: '6px',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', color: '#999' }}>
              {new Date(fb.created_at).toLocaleDateString()}
            </span>
            <span style={{ fontSize: '11px', color: '#666' }}>
              {statusLabels[fb.status] || fb.status}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
