import { CollisionSystem2D } from '../systems/CollisionSystem2D';
import { CollisionDebugRenderer } from '../collision2d/CollisionDebugRenderer';
import { addCollisionDemo } from './CollisionDemo';
// import { Collider2D, CollisionLayer } from '../components/Collider2D';
// import { TileLayoutSystem } from '../systems/TileLayoutSystem';
import { tileSize } from '../systems/TileLayoutSystem';
import {
  OrthographicCamera,
  Scene,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { SpriteComponent } from '../components/SpriteComponent';
import { World, type Entity } from '../ecs/World';
import { PlayerBuilder } from '../entities/PlayerBuilder';
import { KeyboardInputSystem } from '../systems/KeyboardInputSystem';
import { CameraFollowSystem } from '../systems/CameraFollowSystem';
import { PlayerMovementSystem } from '../systems/PlayerMovementSystem';
import { RenderSyncSystem } from '../systems/RenderSyncSystem';
import { SpriteAnimationSystem } from '../systems/SpriteAnimationSystem';
import { SpriteSortingSystem } from '../systems/SpriteSortingSystem';
import { ThreeRenderSystem } from '../systems/ThreeRenderSystem';
import type { GameScene } from './GameScene';
import { BattleBackgroundSystem } from '../systems/BattleBackgroundSystem';
import { BattleBackgroundComponent } from '../components/BattleBackgroundComponent';
import { ShadowBuilder } from '../entities/ShadowBuilder';
import { Shadow } from '../components/Shadow';
import { Transform } from '../components/Transform';
import { Renderable } from '../components/Renderable';
import { DialogueTriggerComponent } from '../components/DialogueTriggerComponent';
import { DialogueRepository } from '../dialogue/DialogueCore';
import { assetManager } from '../assets';
import { DialogueSystem } from '../systems/DialogueSystem';
import { DialogueUISystem } from '../systems/DialogueUISystem';
import { DialogueInteractionSystem } from '../systems/DialogueInteractionSystem';

const PLAYER_SPAWN = new Vector3(5 * tileSize, 0.03, 4 * tileSize);

export class MainWorldScene implements GameScene {
  private readonly scene = new Scene();
  private readonly wireframeMaterial = new SpriteMaterial({ depthTest: false, depthWrite: false });
  private readonly camera = new OrthographicCamera(-8, 8, 5, -5, 0.1, 100);
  private readonly world = new World();
  private readonly dialogue = new DialogueSystem(new DialogueRepository(), this.world);
  private readonly collision = new CollisionSystem2D();
  private readonly collisionDebug = new CollisionDebugRenderer(this.scene, this.collision.collision);
  private readonly renderSystem: ThreeRenderSystem;
  private accumulator = 0;
  private playerEntity?: Entity;
  private getCameraTargetEntity?: () => Entity;

  constructor(renderer: WebGLRenderer) {
    this.renderSystem = new ThreeRenderSystem(renderer, this.scene, this.camera);
    this.collision.attachDebugRenderer(this.collisionDebug);
    // Keep sprite billboarding and draw the two triangle outlines in sprite UV space.
    this.wireframeMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying vec2 wireUv;\n' + shader.vertexShader.replace(
        '#include <uv_vertex>', '#include <uv_vertex>\nwireUv = uv;',
      );
      shader.fragmentShader = 'varying vec2 wireUv;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `vec2 border = min(wireUv, 1.0 - wireUv) / fwidth(wireUv);
         float diagonal = wireUv.x - wireUv.y;
         if (min(border.x, border.y) > 1.0 && abs(diagonal) > 0.5 * fwidth(diagonal)) discard;`,
      );
    };
    this.scene.background = null;
    this.camera.position.set(PLAYER_SPAWN.x, PLAYER_SPAWN.y + 12, PLAYER_SPAWN.z);
    // Look down the Y axis with negative Z at the top of the screen.
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(PLAYER_SPAWN);
    this.camera.updateMatrixWorld();


    /*
    const layout = new TileLayoutSystem([
      '000000000000000000000000000000000000',
      '01113111111111111111111111111111111',
      '01223412211111111333330000000333333',
      '011111111111111113333333333333333',
      '011211111111111111111111111111113',
      '011111101111111111111111111111113',
      '011111101111111111111111111111113',
      '01122111111111111111111111111111333333333',
      '01112111111111111111111111111111111111113',
      '033333313333333313333333333333333333333113',
      '033332111333333311111111111111111111111313',
      '033333313333333313333333333333333333333313',
      '311111111111111111111111111111111111111113',
      '333333313333333313333333333333333333333313',
      '311111111111111111111111111111111111111113',
      '333333313333333313333333333333333333333313',
      '311111111111111111111111111111111111111113',
      '333333313333333313333333333333333333333313',
      '311111111111111111111111111111111111111113',
      '333333333311111111111333333333333333333333',
      '0000000003333333333333',
    ]);

    void layout.load(this.scene).then(() => {
      layout.forEachSolid((column, row) => {
        const entity = this.world.createEntity();
        this.world.addComponent(entity, new Transform(new Vector3(column * tileSize, 0, row * tileSize)));
        this.world.addComponent(entity, new Collider2D(tileSize, tileSize, {
          layer: CollisionLayer.Environment,
        }));
      });
    }).catch(console.error);
    */

    this.createPlayer();
    addCollisionDemo(this.world, this.scene, PLAYER_SPAWN);
    this.createDialogueNpc();
    void Promise.all([
      'village-elder', 'blacksmith', 'forest-boss',
    ].map((id) => this.dialogue.repository.load(`dialogues/${id}.json`, (path) => assetManager.loadJson(path))))
      .catch((error: unknown) => console.error('Could not load dialogues', error));

    const battleBackground = this.world.createEntity();
    this.world.addComponent(battleBackground, new BattleBackgroundComponent())

    this.world.addSystem(new KeyboardInputSystem(window, () => this.dialogue.movementLocked, () => this.dialogue.isActive));
    this.world.addSystem(new DialogueInteractionSystem(this.dialogue));
    this.world.addSystem(this.dialogue);
    this.world.addSystem(new PlayerMovementSystem(this.camera, () => this.dialogue.movementLocked));
    this.world.addSystem(this.collision);
    this.world.addSystem({ update: () => this.collisionDebug.update() });
    if (this.getCameraTargetEntity) {
      this.world.addSystem(new CameraFollowSystem(this.camera, this.getCameraTargetEntity(), PLAYER_SPAWN));
    }
    this.world.addSystem(new SpriteAnimationSystem());
    this.world.addSystem(new RenderSyncSystem());
    this.world.addSystem(new SpriteSortingSystem());
    this.world.addSystem(new BattleBackgroundSystem(renderer));
    this.world.addSystem(new DialogueUISystem(this.dialogue));
  }

  /**
   * Creates a sample NPC
   */
  private createDialogueNpc(): void {
    const entity = this.world.createEntity();

    const position = new Vector3(6 * tileSize, 0.03, 4 * tileSize);
    this.world.addComponent(entity, new Transform(position));

    const sprite = this.world.addComponent(entity, new SpriteComponent('sprites/Sprite.json', {
      animation: 'Forward', pixelsPerUnit: 16,
    }));

    this.world.addComponent(entity, new Renderable(sprite.object));
    this.world.addComponent(entity, new DialogueTriggerComponent('village-elder', 'interaction', true, 1.8));
    this.scene.add(sprite.object);
  }

  interact(): void {
    if (this.dialogue.isActive) {
      this.dialogue.confirm();
      return;
    }
    if (this.playerEntity !== undefined && this.dialogue.repository.get('village-elder'))
      this.dialogue.interact(this.playerEntity);
  }

  /**
   * Creates the player and its shadow
   */
  createPlayer(): void {
    // create the player
    const player = new PlayerBuilder(this.world)
      .position(PLAYER_SPAWN.x, PLAYER_SPAWN.y, PLAYER_SPAWN.z)
      .speed(5)
      .collision(0.22)
      .sprite('sprites/Sprite.json', {
        animation: 'Forward',
        pixelsPerUnit: 16,
      })
      .build();
    this.playerEntity = player;
    const playerSprite = this.world.getComponent(player, SpriteComponent);
    if (playerSprite) {
      this.scene.add(playerSprite.object);
    }

    // create the shadow for the player
    const shadow = new ShadowBuilder(this.world).position(PLAYER_SPAWN.x, PLAYER_SPAWN.y - .2, PLAYER_SPAWN.z)
      .build()
    const shadowSprite = this.world.getComponent(shadow, SpriteComponent);
    if (shadowSprite) {
      this.scene.add(shadowSprite.object)
    }

    this.world.addComponent(player, new Shadow(shadow));


    // the camera should follow the shadow of the player not the player it self
    this.getCameraTargetEntity = () => shadow
  }

  toggleWireframe(): boolean {
    const enabled = this.scene.overrideMaterial === null;
    this.scene.overrideMaterial = enabled ? this.wireframeMaterial : null;
    return enabled;
  }

  toggleCollisionDebug(): boolean {
    const enabled = !this.collision.debugEnabled;
    this.collision.setDebugEnabled(enabled);
    return enabled;
  }

  update(deltaSeconds: number): void {
    const step = 1 / 60;
    this.accumulator = Math.min(this.accumulator + deltaSeconds, .1);
    while (this.accumulator >= step) {
      this.world.update(step);
      this.dialogue.events.flush();
      this.accumulator -= step;
    }
    this.renderSystem.update({ world: this.world, deltaSeconds });
  }

  resize(width: number, height: number): void {
    const viewHeight = 10;
    const viewWidth = viewHeight * (width / Math.max(height, 1));
    this.camera.left = -viewWidth / 2;
    this.camera.right = viewWidth / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.updateProjectionMatrix();
  }
}
