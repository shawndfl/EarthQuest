import { Camera, Scene, WebGLRenderer } from 'three';
import type { System, UpdateEvent } from '../ecs/World';

export class ThreeRenderSystem implements System {
  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
  ) {}

  update(_event: UpdateEvent): void {
    // Preserve the color buffer drawn by earlier render systems and render this scene
    // through the transparent canvas configured by the application.
    this.renderer.autoClear = false;
    this.renderer.render(this.scene, this.camera);
  }
}
