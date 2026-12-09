import type Engine from '../battleBackgrounds/engine';
import { Component } from './Component';

export class BattleBackgroundComponent extends Component {

  backgroundEngine?: Engine;
  loadingBattlePromise?: Promise<void>;

}
