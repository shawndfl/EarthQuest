import type { Object3D } from 'three';
import { Component } from './Component';

export class Renderable extends Component {
  constructor(public readonly object: Object3D) {
    super();
  }
}
