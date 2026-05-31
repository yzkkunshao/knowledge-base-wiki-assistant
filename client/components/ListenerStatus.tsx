import { Badge, Typography } from 'antd';
import { useAtomValue } from 'jotai';
import { listenersAtom, isWatchingAtom } from '../atoms/listeners';

export default function ListenerStatus() {
  const listeners = useAtomValue(listenersAtom);
  const isWatching = useAtomValue(isWatchingAtom);
  const activeCount = listeners.filter(l => l.enabled).length;

  return (
    <Badge count={activeCount} offset={[4, 0]} title={`${activeCount}/${listeners.length} listeners active`}>
      <Typography.Text style={{ fontSize: 12 }}>
        {isWatching ? '监听中' : '空闲'}
      </Typography.Text>
    </Badge>
  );
}
