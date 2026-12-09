import type ROM from './rom';

export default class BackgroundLayer {
  constructor(index: number, rom: ROM);

  loadEntry(index: number): void;
}
