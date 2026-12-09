import { Vector3 } from 'three';
import { Component } from './Component';

/** Square footprint centered on the entity's feet in the XZ plane. */
export class Collision extends Component {
  readonly displacement = new Vector3();

  constructor(readonly halfWidth: number) {
    super();
  }
}
