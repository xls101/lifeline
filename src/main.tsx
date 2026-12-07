import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { registerOfflineSupport } from './utils/offlineCache';

// 在安全上下文中注册 Workbox PWA；无域名 HTTP IP 环境下自动跳过 SW 注册并启用纯客户端兜底缓存
registerOfflineSupport();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
