import '@ant-design/v5-patch-for-react-19';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/preflight.css';
import './styles/invoiceLedger.css';
import './styles/utilities.css';
import './styles/studio.css';

import { protectHostingBadge } from './hostingBadge';

protectHostingBadge();

const root = document.getElementById('root');
if (!root) throw new Error('InvoiceLedger root is missing.');
createRoot(root).render(<App />);
