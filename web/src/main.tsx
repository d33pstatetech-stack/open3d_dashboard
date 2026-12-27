import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { installMockApiIfRequested, MOCK_API_ENABLED } from './api/transport';
import { Boundary, Notice } from './ui/common';
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('missing #root element');
const root = createRoot(container);
void installMockApiIfRequested().then(mock => {
  root.render(<StrictMode><Boundary>{MOCK_API_ENABLED && !mock.installed ? <Notice>Mock API could not start: {mock.reason}</Notice> : <App />}</Boundary></StrictMode>);
});
