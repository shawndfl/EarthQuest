import type ROM from './rom';

export default class BackgroundLayer {
  constructor(index: number, rom: ROM);
  readonly entry: number;

  loadEntry(index: number): void;
}
