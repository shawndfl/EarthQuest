import { Object3D, type Vector3 } from 'three';
import { Component } from './Component';

export class Transform extends Component {
  readonly object3D: Object3D = new Object3D();

  get position(): Vector3 {
    return this.object3D.position;
  }

  constructor(position: Vector3, parent?: Object3D) {
    super()
    this.object3D.position.copy(position)
    if (parent) {
      parent.add(this.object3D)
    }
  }
}
