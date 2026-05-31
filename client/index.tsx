import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, theme } from 'antd';
import { XProvider } from '@ant-design/x';
import zhCN from 'antd/locale/zh_CN';
import { Provider, useAtomValue } from 'jotai';
import { themeModeAtom } from './atoms/theme';
import App from './App';
import { SharedSessionPage } from './components/SharedSessionPage';
import './App.css';

function ThemedApp() {
  const themeMode = useAtomValue(themeModeAtom);

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: themeMode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm,
      }}
    >
      <XProvider>
        <App />
      </XProvider>
    </ConfigProvider>
  );
}

const root = createRoot(document.getElementById('root')!);

// Hash-based routing: #/shared/:token → share page, else → main app
function Router() {
  const [route, setRoute] = useState(window.location.hash);

  useEffect(() => {
    const handleHashChange = () => setRoute(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  if (route.startsWith('#/shared/')) {
    const token = route.replace('#/shared/', '');
    return (
      <ConfigProvider locale={zhCN}>
        <Provider>
          <SharedSessionPage token={token} />
        </Provider>
      </ConfigProvider>
    );
  }

  return (
    <Provider>
      <ThemedApp />
    </Provider>
  );
}

root.render(<Router />);
