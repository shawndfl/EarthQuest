import type { Vector3 } from 'three';
import { Component } from './Component';

export class Transform extends Component {
  constructor(public readonly position: Vector3) {
    super()
  }
}
