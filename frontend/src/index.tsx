import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/preflight.css';
import './styles/invoiceLedger.css';

const root = document.getElementById('root');
if (!root) throw new Error('InvoiceLedger root is missing.');
createRoot(root).render(<App />);
