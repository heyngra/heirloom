import { createRoot } from 'react-dom/client';
import { api, errorText } from './api.ts';
import { App } from './App.tsx';
import { getState, keepBackup, openStory } from './store.ts';

const root = document.getElementById('root')!;

window.addEventListener('pagehide', keepBackup);
window.addEventListener('beforeunload', (event) => {
  keepBackup();
  if (getState() && getState().status !== 'saved') event.preventDefault();
});

try {
  const stories = await api.stories();
  await openStory((stories.find(({ live }) => live) ?? stories[0]!).id);
  createRoot(root).render(<App />);
} catch (error) {
  root.textContent = `The editor could not start: ${errorText(error)}`;
}
