import './style.css';
import { WebGLRenderer } from 'three';
import { MainWorldScene } from './scenes/MainWorldScene';

const canvasElement = document.querySelector<HTMLCanvasElement>('#canvas');
if (!canvasElement) throw new Error('Game canvas was not found');
const canvas: HTMLCanvasElement = canvasElement;

// Pixel-art tiles use nearest sampling. Multisampling their overlapping quad edges creates seams.
const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const activeScene = new MainWorldScene(renderer);
const wireframeButton = document.querySelector<HTMLButtonElement>('#wireframe');
if (!wireframeButton) throw new Error('Wireframe button was not found');
wireframeButton.addEventListener('click', () => {
  wireframeButton.setAttribute('aria-pressed', String(activeScene.toggleWireframe()));
});
document.querySelector<HTMLButtonElement>('#interact')?.addEventListener('click', () => activeScene.interact());
const collisionDebugButton = document.querySelector<HTMLButtonElement>('#collision-debug');
collisionDebugButton?.addEventListener('click', () => {
  collisionDebugButton.setAttribute('aria-pressed', String(activeScene.toggleCollisionDebug()));
});
window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'c')
    collisionDebugButton?.setAttribute('aria-pressed', String(activeScene.toggleCollisionDebug()));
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
