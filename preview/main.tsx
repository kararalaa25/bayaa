/** The real app and the real server code, running in one page on sample data. Nothing reaches Instagram. */
import { createRoot } from 'react-dom/client';
import { DECISION_SCHEMA } from '../server/agent';
import { createApp } from '../server/app';
import { demoBrain } from '../server/brains';
import { seed } from '../server/seed';
import { MemoryStore } from '../server/store';
import type { Brain } from '../server/types';
import { App } from '../src/App';
import { net } from '../src/lib';

let sample: any = null;
(window as any).claude?.use?.('sample').then(
  (s: any) => {
    sample = s;
  },
  () => {},
);
const brain: Brain = async input => {
  if (!sample) return demoBrain(input);
  const prompt = `${input.system}\n\nCHAT SO FAR\n${input.history.map(h => `${h.role === 'user' ? 'CUSTOMER' : 'SHOP'}: ${h.text}`).join('\n')}\n${input.note ? `\nYour previous draft was not sent. ${input.note}\n` : ''}\nAnswer the last customer message. Return only JSON matching this schema:\n${JSON.stringify(DECISION_SCHEMA)}`;
  try {
    return await sample.json(prompt, { cache: false });
  } catch (e: any) {
    if (e?.code === 'not_granted') sample = null;
    return demoBrain(input);
  }
};
const store = new MemoryStore();
const app = createApp({
  store,
  brain,
  secret: 'preview',
  baseUrl: 'https://preview.invalid',
  demoUser: await seed(store),
  admins: ['demo@example.com'],
});
net.memoryRoutes = true;
net.transport = (path, init) => app.request('https://preview.invalid' + path, init);
createRoot(document.getElementById('root')!).render(
  <>
    <p className="note">معاينة ببيانات تجريبية · Preview with sample data</p>
    <App />
  </>,
);
