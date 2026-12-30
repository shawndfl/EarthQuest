import './style.css';
import { WebGLRenderer } from 'three';
import { MainWorldScene } from './scenes/MainWorldScene';

export async function startGame(app: HTMLElement, editorPath: string): Promise<void> {
  const template = document.querySelector<HTMLTemplateElement>('#game-ui');
  if (!template) throw new Error('Game controls were not found.');
  app.append(template.content.cloneNode(true));
  const canvas = app.querySelector<HTMLCanvasElement>('#canvas')!;
  app.querySelector<HTMLAnchorElement>('#open-editor')!.href = editorPath;

  // Pixel-art tiles use nearest sampling. Multisampling their overlapping quad edges creates seams.
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true });
  const activeScene = await MainWorldScene.load(renderer);
  app.querySelector<HTMLButtonElement>('#interact')!.addEventListener('click', () => activeScene.interact());
  const collisionDebugButton = app.querySelector<HTMLButtonElement>('#collision-debug')!;
  function toggleCollisionDebug(): void {
    collisionDebugButton.setAttribute('aria-pressed', String(activeScene.toggleCollisionDebug()));
  }
  collisionDebugButton.addEventListener('click', toggleCollisionDebug);
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'c') toggleCollisionDebug();
  });

  function resize(): void {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    activeScene.resize(width, height);
  }

  new ResizeObserver(resize).observe(canvas);
  resize();

  let previousTime = performance.now();
  function frame(currentTime: number): void {
    const deltaSeconds = Math.min((currentTime - previousTime) / 1000, 0.1);
    previousTime = currentTime;
    activeScene.update(deltaSeconds);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
