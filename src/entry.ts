const app = document.getElementById('app');
if (!app) throw new Error('App container was not found.');

const base = import.meta.env.BASE_URL;
const editorPath = base + 'editor';
const isEditor = location.pathname.replace(/\/$/, '') === editorPath;
const start = isEditor
  ? import('./editor/main').then(({ startEditor }) => startEditor(app, base))
  : import('./main').then(({ startGame }) => startGame(app, editorPath));

void start.catch((error: unknown) => {
  console.error(error);
  const message = document.createElement('p');
  message.role = 'alert';
  message.style.cssText = 'background:#101826;color:white;font:16px system-ui;padding:1rem';
  message.textContent = error instanceof Error ? error.message : 'The page could not load.';
  app.replaceChildren(message);
});
