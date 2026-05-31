import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { XProvider } from '@ant-design/x';
import zhCN from 'antd/locale/zh_CN';
import App from './App';
import './App.css';

const root = createRoot(document.getElementById('root')!);
root.render(
  <ConfigProvider locale={zhCN}>
    <XProvider>
      <App />
    </XProvider>
  </ConfigProvider>
);
