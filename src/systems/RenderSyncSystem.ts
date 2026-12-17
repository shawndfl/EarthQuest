import { Quaternion, Vector3 } from 'three';
import type { System, UpdateEvent } from '../ecs/World';
import { Renderable } from '../components/Renderable';
import { Transform } from '../components/Transform';

export class RenderSyncSystem implements System {
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();

  update({ world }: UpdateEvent): void {
    for (const [, transform, renderable] of world.query(Transform, Renderable)) {
      transform.object3D.updateWorldMatrix(true, false);
      transform.object3D.matrixWorld.decompose(this.position, this.rotation, this.scale);
      renderable.object.position.copy(this.position);
      renderable.object.quaternion.copy(this.rotation);
      renderable.object.scale.copy(this.scale);
    }
  }
}
