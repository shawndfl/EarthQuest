import './editor.css';
import { WebGLRenderer } from 'three';
import { BATTLE_BACKGROUND_COUNT } from '../battleBackgrounds/backgroundEntries';
import { BattleBackgroundComponent } from '../components/BattleBackgroundComponent';
import { World } from '../ecs/World';
import {
  COLLISION_BOX_COLORS, isCollisionBoxKind, parseCollisionLayout,
  type CollisionBoxData, type CollisionLayout, type GroundPoint,
} from '../levels/CollisionLayout';
import { loadCollisionLayout, saveCollisionLayout, serializeCollisionLayout } from '../levels/CollisionLayoutStore';
import { BattleBackgroundSystem } from '../systems/BattleBackgroundSystem';
import { LayoutViewport } from './viewport';

type Tool = 'select' | 'draw' | 'player' | 'pan';
type Gesture = { id: number } & (
  { kind: 'pan'; clientX: number; clientY: number } |
  { kind: 'draw'; start: GroundPoint } |
  { kind: 'box' | 'player'; offset: GroundPoint }
);

const controls = `
  <header class="editor-header">
    <h1>Collision editor</h1>
    <div class="file-actions">
      <span id="save-state">No unsaved changes</span>
      <button type="button" id="import">Import JSON</button>
      <input type="file" id="file" accept=".json,application/json" hidden>
      <button type="button" id="export">Export JSON</button>
      <button type="button" id="save" class="primary">Save layout</button>
      <a id="play-world" href="/">Play world ↗</a>
    </div>
  </header>
  <main class="editor-body">
    <section class="stage" aria-label="Collision layout">
      <div class="toolbar">
        <div class="tool-group" role="group" aria-label="Editor tools">
          <button type="button" data-tool="select" aria-pressed="true">Select</button>
          <button type="button" data-tool="draw" aria-pressed="false">Draw box</button>
          <button type="button" data-tool="player" aria-pressed="false">Place player</button>
          <button type="button" data-tool="pan" aria-pressed="false">Pan</button>
        </div>
        <div class="tool-group" role="group" aria-label="Viewport zoom">
          <button type="button" id="zoom-out" aria-label="Zoom out">−</button>
          <button type="button" id="zoom-in" aria-label="Zoom in">+</button>
          <button type="button" id="fit">Fit layout</button>
        </div>
      </div>
      <div class="viewport">
        <canvas id="background-preview" aria-hidden="true"></canvas>
        <svg id="layout" aria-label="Top-down layout preview"></svg>
        <span id="tool-hint">Drag a box or the player marker to move it.</span>
        <span id="viewport-axes" aria-hidden="true">X → &nbsp; Z ↓</span>
      </div>
    </section>
    <aside class="inspector" aria-label="Layout properties">
      <section class="inspector-section">
        <h2>Battle background</h2>
        <div id="background-controls"></div>
        <p id="preview-status" role="status" hidden></p>
      </section>
      <section class="inspector-section">
        <h2>Player spawn</h2>
        <form id="spawn-form" class="field-grid">
          <label>X<input id="spawn-x" type="number" step="any" required></label>
          <label>Z<input id="spawn-z" type="number" step="any" required></label>
        </form>
      </section>
      <section class="inspector-section">
        <div class="section-title">
          <h2>Collision boxes</h2>
          <button type="button" id="add-box">Add box</button>
        </div>
        <ul id="box-list"></ul>
        <form id="box-form" class="field-grid" hidden>
          <label class="full">Name<input name="boxName" type="text" required></label>
          <label class="full">Type
            <select name="kind">
              <option value="wall">Wall</option>
              <option value="pushable">Pushable</option>
              <option value="trigger">Trigger</option>
            </select>
          </label>
          <label>X<input name="x" type="number" step="any" required></label>
          <label>Z<input name="z" type="number" step="any" required></label>
          <label>Width (X)<input name="width" type="number" min="0" step="any" required></label>
          <label>Depth (Z)<input name="depth" type="number" min="0" step="any" required></label>
          <label class="full">Rotation (°)<input name="rotation" type="number" step="any" required></label>
          <button type="button" id="delete-box" class="danger full">Delete box</button>
        </form>
      </section>
    </aside>
  </main>
  <p id="editor-status" class="editor-status" role="status"></p>
`;

const toolHints: Record<Tool, string> = {
  select: 'Drag a box or the player marker to move it.',
  draw: 'Click and drag to draw a box.',
  player: 'Click the grid to place the player.',
  pan: 'Drag to pan. Scroll to zoom.',
};

function rounded(point: GroundPoint): GroundPoint {
  return { x: Number(point.x.toFixed(3)), z: Number(point.z.toFixed(3)) };
}

function boxBetween(start: GroundPoint, end: GroundPoint): CollisionBoxData {
  return {
    ...rounded({ x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 }),
    width: Number(Math.abs(start.x - end.x).toFixed(3)),
    depth: Number(Math.abs(start.z - end.z).toFixed(3)),
    name: '', kind: 'wall', rotation: 0,
  };
}

class CollisionEditor {
  private readonly viewport: LayoutViewport;
  private readonly background: BattleBackgroundComponent;
  private readonly boxForm: HTMLFormElement;
  private readonly spawnForm: HTMLFormElement;
  private tool: Tool = 'select';
  private selected?: number;
  private gesture?: Gesture;
  private draft?: CollisionBoxData;
  private dirty = false;

  constructor(private readonly app: HTMLElement, private layout: CollisionLayout, gamePath: string) {
    document.title = 'Collision editor | Earth Quest';
    app.className = 'collision-editor';
    app.innerHTML = controls;
    this.element<HTMLAnchorElement>('#play-world').href = gamePath;
    this.viewport = new LayoutViewport(this.element<SVGSVGElement>('#layout'));
    this.background = new BattleBackgroundComponent(layout.backgrounds);
    this.boxForm = this.element<HTMLFormElement>('#box-form');
    this.spawnForm = this.element<HTMLFormElement>('#spawn-form');
    this.bindControls();
    this.bindViewport();
    this.refreshBackgroundControls();
    this.refresh();
    this.startPreview();
  }

  private element<T extends Element = HTMLElement>(selector: string): T {
    return this.app.querySelector<T>(selector)!;
  }

  private bindControls(): void {
    this.app.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((button) => {
      button.onclick = () => this.setTool(button.dataset.tool as Tool);
    });
    this.element('#zoom-in').onclick = () => { this.viewport.zoom(1.25); this.draw(); };
    this.element('#zoom-out').onclick = () => { this.viewport.zoom(0.8); this.draw(); };
    this.element('#fit').onclick = () => { this.viewport.fit(this.layout); this.draw(); };
    this.element('#add-box').onclick = () => {
      this.addBox({ ...rounded(this.viewport.getCenter()), name: '', kind: 'wall', width: 1, depth: 1, rotation: 0 });
      this.setTool('select');
    };
    this.element('#delete-box').onclick = () => {
      if (this.selected === undefined) return;
      this.layout.boxes.splice(this.selected, 1);
      this.selected = undefined;
      this.setDirty(true);
      this.refresh();
      this.element<HTMLButtonElement>('#add-box').focus();
    };

    this.boxForm.addEventListener('change', () => this.applyBoxForm());
    this.boxForm.addEventListener('submit', (event) => { event.preventDefault(); this.applyBoxForm(); });
    this.spawnForm.addEventListener('change', () => this.applySpawnForm());
    this.spawnForm.addEventListener('submit', (event) => { event.preventDefault(); this.applySpawnForm(); });

    const fileInput = this.element<HTMLInputElement>('#file');
    this.element('#import').onclick = () => fileInput.click();
    fileInput.onchange = () => { void this.importFile(fileInput); };
    this.element('#save').onclick = () => this.writeLayout(false);
    this.element('#export').onclick = () => this.writeLayout(true);
    window.addEventListener('beforeunload', (event) => {
      if (this.dirty) { event.preventDefault(); event.returnValue = ''; }
    });
  }

  private setTool(tool: Tool): void {
    this.tool = tool;
    this.app.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    });
    this.viewport.svg.dataset.tool = tool;
    this.element('#tool-hint').textContent = toolHints[tool];
  }

  private bindViewport(): void {
    const svg = this.viewport.svg;
    svg.addEventListener('pointerdown', (event) => {
      if (this.gesture || (event.button !== 0 && event.button !== 1)) return;
      event.preventDefault();
      const { clientX, clientY, pointerId: id } = event;
      const point = this.viewport.project(clientX, clientY);
      const target = event.target instanceof Element ? event.target : undefined;
      if (event.button === 1 || this.tool === 'pan') {
        this.gesture = { kind: 'pan', id, clientX, clientY };
      } else if (this.tool === 'draw') {
        this.gesture = { kind: 'draw', id, start: point };
      } else if (this.tool === 'player' || target?.hasAttribute('data-player')) {
        if (this.tool === 'player') this.movePlayer(rounded(point));
        this.gesture = { kind: 'player', id, offset: { x: this.layout.player.x - point.x, z: this.layout.player.z - point.z } };
      } else {
        const index = target?.getAttribute('data-box');
        this.selected = index != null ? Number(index) : undefined;
        this.refresh();
        if (this.selected !== undefined) {
          const box = this.layout.boxes[this.selected];
          this.gesture = { kind: 'box', id, offset: { x: box.x - point.x, z: box.z - point.z } };
        }
      }
      if (this.gesture) svg.setPointerCapture(id);
    });
    svg.addEventListener('pointermove', (event) => this.movePointer(event));
    svg.addEventListener('pointerup', (event) => this.endGesture(event, true));
    svg.addEventListener('pointercancel', (event) => this.endGesture(event, false));
    svg.addEventListener('lostpointercapture', (event) => this.endGesture(event, false));
    svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (this.gesture) return;
      this.viewport.zoom(Math.exp(Math.min(1, Math.max(-1, -event.deltaY * 0.002))), event);
      this.draw();
    }, { passive: false });
  }

  private movePointer(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.id) return;
    const { clientX, clientY } = event;
    if (gesture.kind === 'pan') {
      this.viewport.pan(clientX - gesture.clientX, clientY - gesture.clientY);
      gesture.clientX = clientX;
      gesture.clientY = clientY;
      this.draw();
      return;
    }
    const point = this.viewport.project(clientX, clientY);
    if (gesture.kind === 'draw') {
      this.draft = boxBetween(gesture.start, point);
      this.draw();
      return;
    }
    const position = rounded({ x: point.x + gesture.offset.x, z: point.z + gesture.offset.z });
    if (gesture.kind === 'player') {
      this.movePlayer(position);
    } else if (this.selected !== undefined) {
      const box = this.layout.boxes[this.selected];
      if (box.x === position.x && box.z === position.z) return;
      Object.assign(box, position);
      this.boxInput('x').value = String(position.x);
      this.boxInput('z').value = String(position.z);
      this.setDirty(true);
      this.draw();
    }
  }

  private endGesture(event: PointerEvent, commit: boolean): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.id) return;
    this.gesture = undefined;
    this.draft = undefined;
    if (commit && gesture.kind === 'draw') {
      const box = boxBetween(gesture.start, this.viewport.project(event.clientX, event.clientY));
      if (box.width > 0 && box.depth > 0) this.addBox(box);
    }
    this.draw();
  }

  private addBox(box: CollisionBoxData): void {
    let number = this.layout.boxes.length + 1;
    while (this.layout.boxes.some(({ name }) => name === `Box ${number}`)) number++;
    this.selected = this.layout.boxes.push({ ...box, name: `Box ${number}` }) - 1;
    this.setDirty(true);
    this.refresh();
  }

  private boxInput(name: string): HTMLInputElement {
    return this.boxForm.elements.namedItem(name) as HTMLInputElement;
  }

  private applyBoxForm(): boolean {
    if (this.selected === undefined) return true;
    const box = this.layout.boxes[this.selected];
    const name = this.boxInput('boxName').value.trim();
    const kind = (this.boxForm.elements.namedItem('kind') as HTMLSelectElement).value;
    const values = ['x', 'z', 'width', 'depth', 'rotation'] as const;
    const numbers = values.map(key => this.boxInput(key).valueAsNumber);
    this.boxInput('boxName').setCustomValidity(name ? '' : 'Enter a box name.');
    for (const dimension of ['width', 'depth']) {
      const field = this.boxInput(dimension);
      field.setCustomValidity(field.valueAsNumber <= 0 ? 'Enter a positive size.' : '');
    }
    if (!this.boxForm.reportValidity() || !isCollisionBoxKind(kind) || !numbers.every(Number.isFinite)) return false;
    const [x, z, width, depth, rotation] = numbers;
    if (!Number.isFinite(width * depth)) {
      this.status('The box dimensions are too large.', true);
      return false;
    }
    if (box.name !== name || box.kind !== kind || values.some((key, index) => box[key] !== numbers[index])) {
      Object.assign(box, { name, kind, x, z, width, depth, rotation });
      this.setDirty(true);
      this.refreshList();
      this.draw();
    }
    return true;
  }

  private applySpawnForm(): boolean {
    if (!this.spawnForm.reportValidity()) return false;
    this.movePlayer({
      x: this.element<HTMLInputElement>('#spawn-x').valueAsNumber,
      z: this.element<HTMLInputElement>('#spawn-z').valueAsNumber,
    });
    return true;
  }

  private movePlayer(point: GroundPoint): void {
    if (point.x === this.layout.player.x && point.z === this.layout.player.z) return;
    this.layout.player = point;
    this.refreshSpawn();
    this.setDirty(true);
    this.draw();
  }

  private refreshSpawn(): void {
    this.element<HTMLInputElement>('#spawn-x').value = String(this.layout.player.x);
    this.element<HTMLInputElement>('#spawn-z').value = String(this.layout.player.z);
  }

  private refreshList(): void {
    const list = this.element('#box-list');
    const items = this.layout.boxes.map((box, index) => {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(index === this.selected));
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.backgroundColor = COLLISION_BOX_COLORS[box.kind];
      button.append(swatch, box.name);
      button.onclick = () => { this.selected = index; this.refresh(); this.boxInput('boxName').focus(); };
      row.append(button);
      return row;
    });
    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'empty-list';
      empty.textContent = 'No collision boxes';
      items.push(empty);
    }
    list.replaceChildren(...items);
  }

  private refreshBackgroundControls(): void {
    const rows = this.layout.backgrounds.map((entry, index) => {
      const row = document.createElement('div');
      row.className = 'background-row';
      const label = document.createElement('label');
      label.htmlFor = `layer-${index}`;
      label.textContent = `Layer ${index + 1}`;
      const input = document.createElement('input');
      input.id = label.htmlFor;
      input.type = 'number';
      input.min = '0';
      input.max = String(BATTLE_BACKGROUND_COUNT - 1);
      input.step = '1';
      input.required = true;
      input.value = String(entry);
      const updateEntry = (value: number): void => {
        const next = [...this.layout.backgrounds] as [number, number];
        if (value === next[index]) return;
        next[index] = value;
        this.layout.backgrounds = this.background.entries = next;
        input.value = String(value);
        this.setDirty(true);
      };
      input.onchange = () => {
        if (input.reportValidity()) updateEntry(input.valueAsNumber);
        else input.value = String(this.layout.backgrounds[index]);
      };
      const cycle = (step: number): HTMLButtonElement => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = step < 0 ? '‹' : '›';
        button.setAttribute('aria-label', `${step < 0 ? 'Previous' : 'Next'} background for layer ${index + 1}`);
        button.onclick = () => updateEntry(
          (this.layout.backgrounds[index] + step + BATTLE_BACKGROUND_COUNT) % BATTLE_BACKGROUND_COUNT,
        );
        return button;
      };
      row.append(label, cycle(-1), input, cycle(1));
      return row;
    });
    this.element('#background-controls').replaceChildren(...rows);
  }

  private refresh(): void {
    this.refreshList();
    this.refreshSpawn();
    const box = this.selected === undefined ? undefined : this.layout.boxes[this.selected];
    this.boxForm.hidden = !box;
    if (box) {
      this.boxInput('boxName').value = box.name;
      (this.boxForm.elements.namedItem('kind') as HTMLSelectElement).value = box.kind;
      for (const key of ['x', 'z', 'width', 'depth', 'rotation'] as const) {
        this.boxInput(key).value = String(box[key]);
        this.boxInput(key).setCustomValidity('');
      }
      this.boxInput('boxName').setCustomValidity('');
    }
    this.draw();
  }

  private draw(): void {
    this.viewport.draw(this.layout, this.selected, this.draft);
  }

  private setDirty(dirty: boolean): void {
    this.dirty = dirty;
    this.element('#save-state').textContent = dirty ? 'Unsaved changes' : 'No unsaved changes';
  }

  private status(message: string, error = false): void {
    const status = this.element('#editor-status');
    status.textContent = message;
    status.classList.toggle('error', error);
  }

  private async importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    if (this.dirty && !window.confirm('Replace your unsaved edits with this layout?')) {
      input.value = '';
      return;
    }
    input.disabled = true;
    try {
      this.layout = parseCollisionLayout(JSON.parse(await file.text()));
      this.background.entries = this.layout.backgrounds;
      this.selected = undefined;
      this.viewport.fit(this.layout);
      this.refreshBackgroundControls();
      this.refresh();
      this.setDirty(true);
      this.status('Layout imported. Save to use it in the main world.');
    } catch (error) {
      this.status(error instanceof Error ? error.message : 'Could not import the layout.', true);
    } finally {
      input.value = '';
      input.disabled = false;
    }
  }

  private writeLayout(download: boolean): void {
    if (!this.applyBoxForm() || !this.applySpawnForm()) return;
    try {
      if (download) {
        const url = URL.createObjectURL(new Blob([serializeCollisionLayout(this.layout)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'collision-layout.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.status('Exported collision-layout.json.');
      } else {
        saveCollisionLayout(this.layout);
        this.setDirty(false);
        this.status('Layout saved in this browser. Open Play world to use it.');
      }
    } catch (error) {
      this.status(error instanceof Error ? error.message : 'Could not save the layout.', true);
    }
  }

  private startPreview(): void {
    const canvas = this.element<HTMLCanvasElement>('#background-preview');
    const previewStatus = this.element('#preview-status');
    let renderer: WebGLRenderer | undefined;
    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
    } catch {
      previewStatus.hidden = false;
      previewStatus.textContent = 'Background preview requires WebGL.';
    }
    let fitted = false;
    const resize = (): void => {
      const { width, height } = this.viewport.svg.getBoundingClientRect();
      if (!width || !height) return;
      if (!fitted) {
        this.viewport.fit(this.layout);
        fitted = true;
      }
      renderer?.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer?.setSize(width, height, false);
      this.draw();
    };
    new ResizeObserver(resize).observe(this.viewport.svg);
    resize();
    if (!renderer) return;

    const world = new World();
    world.addComponent(world.createEntity(), this.background);
    world.addSystem(new BattleBackgroundSystem(renderer));
    let previous = performance.now();
    const frame = (now: number): void => {
      world.update(Math.min((now - previous) / 1000, 0.1));
      previous = now;
      if (this.background.loadError) {
        previewStatus.hidden = false;
        previewStatus.textContent = 'The battle background could not load.';
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

export async function startEditor(app: HTMLElement, gamePath: string): Promise<void> {
  new CollisionEditor(app, await loadCollisionLayout(), gamePath);
}
