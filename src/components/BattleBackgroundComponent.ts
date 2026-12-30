import type Engine from '../battleBackgrounds/engine';
import type { BackgroundEntries } from '../battleBackgrounds/backgroundEntries';
import { Component } from './Component';

export class BattleBackgroundComponent extends Component {
  backgroundEngine?: Engine;
  loadingBattlePromise?: Promise<void>;
  loadError?: unknown;

  constructor(public entries: BackgroundEntries) {
    super();
  }
}
