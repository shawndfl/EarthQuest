import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, Vector3 } from 'three';
import { BodyType, Collider2D, CollisionLayer, CollisionType } from '../components/Collider2D';
import { Renderable } from '../components/Renderable';
import { Transform } from '../components/Transform';
import type { World } from '../ecs/World';
import { COLLISION_BOX_COLORS, type CollisionBoxData } from './CollisionLayout';

export function addCollisionBoxes(world: World, scene: Scene, boxes: CollisionBoxData[]): void {
  for (const { name, x, z, width, depth, rotation, kind } of boxes) {
    const entity = world.createEntity();
    const transform = world.addComponent(entity, new Transform(new Vector3(x, .02, z)));
    transform.object3D.rotation.y = -(rotation % 360) * Math.PI / 180;

    world.addComponent(entity, new Collider2D(width, depth, {
      bodyType: kind === 'pushable' ? BodyType.Dynamic : BodyType.Static,
      collisionType: kind === 'trigger' ? CollisionType.Trigger : CollisionType.Solid,
      layer: kind === 'pushable' ? CollisionLayer.Enemy :
        kind === 'trigger' ? CollisionLayer.Interactable : CollisionLayer.Environment,
    }));

    const group = new Group();
    group.name = name;
    group.position.copy(transform.position);
    group.quaternion.copy(transform.object3D.quaternion);
    const material = new MeshBasicMaterial({
      color: COLLISION_BOX_COLORS[kind], transparent: true, opacity: .55,
      depthTest: false,
    });
    const mesh = new Mesh(new PlaneGeometry(width, depth), material);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    world.addComponent(entity, new Renderable(group));
    scene.add(group);
  }
}
