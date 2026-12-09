import { Component } from './Component';

export class Player extends Component {
  constructor(public speed = 4) {
    super();
  }
}
