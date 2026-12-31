import '@fontsource/lalezar/400.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import './style.css';
import { Dash } from './Dash';
import { LangProvider, net, ToastProvider, usePath } from './lib';
import { Auth, Landing, Privacy } from './Site';
function Routes() {
  const p = usePath();
  if (p.startsWith('/app') || (net.memoryRoutes && (p === '/login' || p === '/signup'))) return <Dash />;
  const m = p.slice(1);
  if (m === 'login' || m === 'signup' || m === 'forgot' || m === 'reset') return <Auth key={m} mode={m} />;
  return p === '/privacy' ? <Privacy /> : <Landing />;
}
export const App = () => (
  <LangProvider>
    <ToastProvider>
      <Routes />
    </ToastProvider>
  </LangProvider>
);
