import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, Vector3 } from 'three';
import { BodyType, Collider2D, CollisionLayer, CollisionType } from '../components/Collider2D';
import { Renderable } from '../components/Renderable';
import { Transform } from '../components/Transform';
import type { World } from '../ecs/World';

const TRIGGER_COLOR = 0x8b5cf6;
const DYNAMIC_BODY_COLOR = 0x3b82f6;
const STATIC_BODY_COLOR = 0x22c55e;

/** Adds walls, pushable bodies, and a trigger around the given point in the main world. */
export function addCollisionDemo(world: World, scene: Scene, origin: Vector3): void {
  // bottom 
  addFixture(2, 0, 2.5, 6);
  addFixture(2, 3, 5, .25);
  addFixture(-3, -2, 3, .2);
  addFixture(-2, 2, 2.5, .3, Math.PI / 4);
  addFixture(0, -3, 1.8, 1.8, 0, BodyType.Dynamic);
  addFixture(-1.5, -3, .8, .8, 0, BodyType.Dynamic);
  addFixture(-3, 1, 1.5, 1.5, 0, BodyType.Static, CollisionType.Trigger);

  function addFixture(x: number, z: number, width: number, height: number, rotation = 0,
    bodyType = BodyType.Static, collisionType = CollisionType.Solid): void {
    const entity = world.createEntity();
    const transform = world.addComponent(entity, new Transform(new Vector3(origin.x + x, .02, origin.z + z)));
    transform.object3D.rotation.y = -rotation;

    world.addComponent(entity, new Collider2D(width, height, {
      bodyType, collisionType,
      layer: bodyType === BodyType.Dynamic ? CollisionLayer.Enemy :
        collisionType === CollisionType.Trigger ? CollisionLayer.Interactable : CollisionLayer.Environment
    }));

    const group = new Group();
    group.position.copy(transform.position);
    group.quaternion.copy(transform.object3D.quaternion);
    const color = collisionType === CollisionType.Trigger ? TRIGGER_COLOR :
      bodyType === BodyType.Dynamic ? DYNAMIC_BODY_COLOR : STATIC_BODY_COLOR;
    const material = new MeshBasicMaterial({
      color, transparent: true, opacity: .55,
      depthTest: false, side: 2
    });
    const mesh = new Mesh(new PlaneGeometry(width, height), material);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    world.addComponent(entity, new Renderable(group));
    scene.add(group);
  }
}
