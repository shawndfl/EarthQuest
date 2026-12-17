/** Base class for ECS components. */
export abstract class Component {
    destroy(): void {
        // cleanup anything this component might be referencing 
    }
}
