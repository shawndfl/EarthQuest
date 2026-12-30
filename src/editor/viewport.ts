import { makeOBB } from '../collision2d/Geometry';
import {
  COLLISION_BOX_COLORS, PLAYER_COLLISION_HALF_WIDTH,
  type CollisionBoxData, type CollisionLayout, type GroundPoint,
} from '../levels/CollisionLayout';

const SVG = 'http://www.w3.org/2000/svg';

function shape(tag: string, attributes: Record<string, number | string>): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

export class LayoutViewport {
  private center: GroundPoint = { x: 0, z: 0 };
  private scale = 60;

  constructor(readonly svg: SVGSVGElement) {}

  getCenter(): GroundPoint {
    return { ...this.center };
  }

  project(clientX: number, clientY: number): GroundPoint {
    const rect = this.svg.getBoundingClientRect();
    return {
      x: this.center.x + (clientX - rect.left - rect.width / 2) / this.scale,
      z: this.center.z + (clientY - rect.top - rect.height / 2) / this.scale,
    };
  }

  pan(dx: number, dy: number): void {
    this.center.x -= dx / this.scale;
    this.center.z -= dy / this.scale;
  }

  zoom(factor: number, anchor?: { clientX: number; clientY: number }): void {
    const before = anchor && this.project(anchor.clientX, anchor.clientY);
    this.scale = Math.min(320, Math.max(0.05, this.scale * factor));
    if (anchor && before) {
      const after = this.project(anchor.clientX, anchor.clientY);
      this.center.x += before.x - after.x;
      this.center.z += before.z - after.z;
    }
  }

  fit(layout: CollisionLayout): void {
    let { x: minX, z: minZ } = layout.player;
    let { x: maxX, z: maxZ } = layout.player;
    for (const box of layout.boxes) {
      const { aabb } = makeOBB(
        { x: box.x, y: box.z }, box.width, box.depth, { x: 0, y: 0 }, (box.rotation % 360) * Math.PI / 180,
      );
      minX = Math.min(minX, aabb.minX);
      minZ = Math.min(minZ, aabb.minY);
      maxX = Math.max(maxX, aabb.maxX);
      maxZ = Math.max(maxZ, aabb.maxY);
    }
    this.center = { x: minX / 2 + maxX / 2, z: minZ / 2 + maxZ / 2 };
    const { width, height } = this.svg.getBoundingClientRect();
    this.scale = Math.max(0.05, Math.min(
      90, Math.max(1, width - 80) / Math.max(4, maxX - minX),
      Math.max(1, height - 80) / Math.max(4, maxZ - minZ),
    ));
  }

  draw(layout: CollisionLayout, selected: number | undefined, draft?: CollisionBoxData): void {
    const rect = this.svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const width = rect.width / this.scale;
    const height = rect.height / this.scale;
    const left = this.center.x - width / 2;
    const top = this.center.z - height / 2;
    this.svg.setAttribute('viewBox', `${left} ${top} ${width} ${height}`);
    const gridStep = 2 ** Math.ceil(Math.log2(24 / this.scale));
    const grid = shape('pattern', {
      id: 'layout-grid', width: gridStep, height: gridStep, patternUnits: 'userSpaceOnUse',
    });
    grid.append(shape('path', {
      d: `M ${gridStep} 0 H 0 V ${gridStep}`,
      fill: 'none', stroke: '#cbd5e1', 'stroke-opacity': '.32', 'stroke-width': 1 / this.scale,
    }));
    const nodes: SVGElement[] = [
      grid,
      shape('rect', { x: left, y: top, width, height, fill: 'url(#layout-grid)', 'pointer-events': 'none' }),
    ];

    layout.boxes.forEach((box, index) => {
      nodes.push(this.boxShape(box, index === selected, index));
    });
    if (draft) nodes.push(this.boxShape(draft, true));

    const radius = Math.max(PLAYER_COLLISION_HALF_WIDTH, 11 / this.scale);
    const player = shape('circle', {
      cx: layout.player.x, cy: layout.player.z, r: radius,
      class: 'spawn-marker', 'data-player': '',
    });
    const crosshair = shape('path', {
      d: `M ${layout.player.x - radius * .55} ${layout.player.z} h ${radius * 1.1}
          M ${layout.player.x} ${layout.player.z - radius * .55} v ${radius * 1.1}`,
      class: 'spawn-crosshair',
    });
    const label = shape('text', {
      x: layout.player.x + radius + 7 / this.scale,
      y: layout.player.z + 4 / this.scale,
      'font-size': 12 / this.scale, class: 'spawn-label',
    });
    label.textContent = 'Player';
    this.svg.replaceChildren(...nodes, player, crosshair, label);
  }

  private boxShape(box: CollisionBoxData, selected: boolean, index?: number): SVGElement {
    const color = COLLISION_BOX_COLORS[box.kind];
    const rect = shape('rect', {
      x: box.x - box.width / 2, y: box.z - box.depth / 2, width: box.width, height: box.depth,
      transform: `rotate(${box.rotation % 360} ${box.x} ${box.z})`,
      fill: color, stroke: selected ? '#fff' : color, class: 'layout-box',
    });
    if (index === undefined) rect.setAttribute('pointer-events', 'none');
    else rect.setAttribute('data-box', String(index));
    return rect;
  }
}
