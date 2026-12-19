import type { Entity } from "../ecs/World";
import { Component } from "./Component";

/**
 * This is used by the PlayerMovementSystem to update the shadow.
 * The shadow is the main collider for the player.
 */
export class Shadow extends Component {
    constructor(readonly childEntity: Entity) {
        super()
    }
}