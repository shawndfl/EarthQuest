# 2D collision system

`Collider2D` is the single collider component for an ECS entity. Collision coordinates use
Three.js X and Z; vertical Y is ignored. The scene runs a 60 Hz fixed simulation step.
`CollisionSystem2D` synchronizes ECS transforms with the rendering-independent
`CollisionWorld2D`, consumes dynamic collider displacement requests, and writes resolved
positions back to transforms. The player builder already creates a dynamic collider.
Tile obstacles are registered once when the tile layout finishes loading.

## Creating colliders

```ts
import { Vector3 } from 'three';
import { Transform } from '../components/Transform';
import { BodyType, Collider2D, CollisionLayer, CollisionType } from '../components/Collider2D';

const wall = world.createEntity();
world.addComponent(wall, new Transform(new Vector3(3, 0, 5)));
world.addComponent(wall, new Collider2D(2, 1, {
  bodyType: BodyType.Static,
  layer: CollisionLayer.Environment,
}));

const box = world.createEntity();
const transform = world.addComponent(box, new Transform(new Vector3(0, 0, 0)));
transform.object3D.rotation.y = -Math.PI / 4; // positive 2D rotation turns X toward Z
world.addComponent(box, new Collider2D(1, 1, {
  bodyType: BodyType.Dynamic,
  inverseMass: 1,
  layer: CollisionLayer.Enemy,
  mask: CollisionLayer.Player | CollisionLayer.Environment,
}));

const door = world.createEntity();
world.addComponent(door, new Transform(new Vector3(7, 0, 5)));
world.addComponent(door, new Collider2D(1, 2, {
  collisionType: CollisionType.Trigger,
  layer: CollisionLayer.Interactable,
  mask: CollisionLayer.Player,
}));
```

Both masks must allow a pair. An entity can hold one `Collider2D`; adding another replaces it.
Set `collider.displacement.x` and `.y` before the collision system's update to request
movement. The adapter clears these values after processing. The second coordinate maps to Z.

## Queries and lifecycle

```ts
const collision = collisionSystem.collision;
const preview = collision.predictMovement(player, { x: 0.5, y: 0 });
if (preview.blocked) console.log(preview.collisions);
const pair = collision.predictCollision(player, door, { x: 0.5, y: 0 });
if (pair.hasEntered) console.log('Would enter door');

collision.onCollisionEnter((a, b) => console.log('enter', a, b));
collision.onCollisionStay((a, b) => console.log('stay', a, b));
collision.onCollisionExit((a, b) => console.log('exit', a, b));

collision.isColliding(player, door);
collision.hasEntered(player, door);
collision.isStaying(player, door);
collision.hasExited(player, door);
collision.getCollisions(player);
```

Prediction does not change transforms, spatial indexes, or committed collision states.
`move` commits a resolved movement, and `finishStep` finalizes pair state once per step.
The ECS adapter calls these in order. Trigger crossings that both begin and end in one
step emit enter and exit.

## Debugging and benchmark

Press **C** or use the collision debug button to show collider outlines, requested and
resolved movement, recent lifecycle events, and statistics.
`CollisionSystem2D.setDebugEnabled` and `setDebugOptions` control the batched renderer,
including optional AABB and QuadTree outlines.
Run `npm run test:collision`, `npm test`, and `npm run bench:collision` for the checks.

## Editing the main world collision layout

Run `npm run dev` and open `/editor` in the game. Use **Draw box** and drag in the viewport,
or use **Add box**. Select a box to drag or edit it, change its type, or delete it. Use
**Place player** or the spawn fields to set the starting position. The arrow buttons cycle
each battle background layer independently.

**Save layout** stores the JSON in the current browser. **Play world** opens the game using
that saved layout. **Export JSON** downloads the same format, and **Import JSON** lets you
edit a downloaded layout. To ship a layout as the default, replace
`public/assets/scenes/collision-layout.json` with the export. A saved browser layout overrides
that default on the same origin.

The version 1 JSON stores the player spawn and collision box centers in world X and Z,
box width and depth in world units, clockwise rotation in degrees, and two battle background
entry numbers. Box types are `wall`, `pushable`, and `trigger`.

## Current limits

Continuous sweeps cover translation of fixed-orientation rectangles. Rotation changes
are sampled in up to 16 angular substeps for transient contacts; angular movement does
not apply positional response, and very thin obstacles can fall between samples.
Dynamic pushes are resolved in deterministic entity order, so a simultaneous
multi-body impact is an approximation rather than a rigid-body solve. Entity IDs in this
ECS are monotonically increasing and never recycled, so pair keys use the existing ID
without a separate generation field. Static-to-static pairs are skipped during normal
contact tracking.
