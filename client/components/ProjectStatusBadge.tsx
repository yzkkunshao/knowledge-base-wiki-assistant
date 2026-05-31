import { Tag } from 'antd';
import { useAtomValue } from 'jotai';
import { projectStatusAtom } from '../atoms/project';

const statusConfig: Record<string, { label: string; color: string }> = {
  developing: { label: '开发中', color: 'warning' },
  testing: { label: '测试中', color: 'processing' },
  released: { label: '已发布', color: 'success' },
};

export function ProjectStatusBadge() {
  const status = useAtomValue(projectStatusAtom);
  const config = statusConfig[status] || statusConfig.developing;

  return <Tag color={config.color}>{config.label}</Tag>;
}
