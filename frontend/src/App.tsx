import {ReadableFields} from './components/features/ReadableFields';
import {TextSizeProvider} from './components/features/textSize';
import {StudioProvider} from './components/features/theme';
import { BrowserRouter } from 'react-router-dom';
import MyRoutes from './components/routes/routes';

// Preserve bookmarked links created before BrowserRouter.
if (window.location.hash.startsWith('#/')) {
  const destination = window.location.hash.slice(1);
  window.history.replaceState(null, '', destination);
}
export default function App() {
  return <TextSizeProvider><StudioProvider><BrowserRouter><ReadableFields/><MyRoutes /></BrowserRouter></StudioProvider></TextSizeProvider>;
}
