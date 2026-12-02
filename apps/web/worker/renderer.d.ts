declare module '*build/rsc/server/index.js' {
  const renderer: {
    fetch(request: Request, runtime: import('../src/server/runtime').RendererRuntime): Promise<Response>;
  };
  export default renderer;
}
