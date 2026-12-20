declare module "*sand-glint/demo/engine.js" {
  export function createSandGlintRenderer(canvas: HTMLCanvasElement, sources: Record<string, string>): {
    render(state: Record<string, number>): void;
    dispose(): void;
  };
}
