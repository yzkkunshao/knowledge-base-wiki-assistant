import { useAtomValue } from 'jotai';
import { projectStatusAtom } from '../atoms/project';

const statusLabels: Record<string, { label: string; color: string }> = {
  developing: { label: '开发中', color: '#f59e0b' },
  testing: { label: '测试中', color: '#3b82f6' },
  released: { label: '已发布', color: '#10b981' },
};

export function ProjectStatusBadge() {
  const status = useAtomValue(projectStatusAtom);
  const info = statusLabels[status] || statusLabels.developing;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '4px 12px',
        borderRadius: '9999px',
        fontSize: '12px',
        fontWeight: 600,
        backgroundColor: `${info.color}20`,
        color: info.color,
        border: `1px solid ${info.color}40`,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: info.color }} />
      {info.label}
    </span>
  );
}
