import * as THREE from 'three';
import Engine from '../battleBackgrounds/engine';
import bgDataUrl from '../assets/data/truncated_backgrounds.dat?url';
import BackgroundLayer from '../battleBackgrounds/rom/background_layer';
import ROM from '../battleBackgrounds/rom/rom';
import type { BackgroundEntries } from '../battleBackgrounds/backgroundEntries';
import type { System, UpdateEvent } from '../ecs/World';
import { BattleBackgroundComponent } from '../components/BattleBackgroundComponent';

function layerOpacity([first, second]: BackgroundEntries): number[] {
  if (first && !second) return [1, 0];
  if (!first && second) return [0, 1];
  return [0.3, 0.3];
}

/** Draws the selected animated background layers before the world scene. */
export class BattleBackgroundSystem implements System {
  private readonly canvas = document.createElement('canvas');
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private texture?: THREE.CanvasTexture;
  private rom?: Promise<ROM>;

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  update({ world, deltaSeconds }: UpdateEvent): void {
    this.renderer.autoClear = false;
    this.renderer.clear();
    const background = world.query(BattleBackgroundComponent)[0]?.[1];
    if (!background) return;
    const engine = background.backgroundEngine;
    if (!engine) {
      if (!background.loadingBattlePromise && !background.loadError) {
        background.loadingBattlePromise = this.buildBackground(background)
          .catch((error: unknown) => {
            background.loadError = error;
            console.error('Error loading background', error);
          })
          .finally(() => { background.loadingBattlePromise = undefined; });
      }
      return;
    }

    const changed = background.entries.some((entry, index) => engine.layers[index].entry !== entry);
    if (changed) {
      background.entries.forEach((entry, index) => {
        if (engine.layers[index].entry !== entry) engine.layers[index].loadEntry(entry);
      });
      engine.alpha = layerOpacity(background.entries);
    }
    engine.update(changed ? 1000 / 30 + 1 : deltaSeconds * 1000);
    if (!this.texture) return;
    this.texture.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth();
  }

  private async buildBackground(background: BattleBackgroundComponent): Promise<void> {
    this.rom ??= fetch(bgDataUrl).then(async (response) => {
      if (!response.ok) throw new Error(`Background data returned HTTP ${response.status}.`);
      return new ROM(new Uint8Array(await response.arrayBuffer()));
    });
    const rom = await this.rom;
    const layers = background.entries.map(entry => new BackgroundLayer(entry, rom));
    const engine = new Engine(layers, {
      fps: 30, aspectRatio: 0, frameSkip: 1, alpha: layerOpacity(background.entries), canvas: this.canvas,
    });
    engine.initialize();
    engine.update(1000 / 30 + 1);
    if (!this.texture) {
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshBasicMaterial({
        map: this.texture, depthTest: false, depthWrite: false,
      });
      this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    }
    background.backgroundEngine = engine;
  }
}
