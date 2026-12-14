import { AbstractRenderer, Application, TextureSource } from "pixi.js";

// Pixel-perfect defaults must be set before any Application.init().
AbstractRenderer.defaultOptions.roundPixels = true;
TextureSource.defaultOptions.scaleMode = "nearest";

export async function createPixiApp(host: HTMLElement): Promise<Application> {
  const app = new Application();
  await app.init({
    width: 8,
    height: 8,
    antialias: false,
    roundPixels: true,
    resolution: 1,
    background: "#181425",
    preference: "webgl",
  });
  app.canvas.dataset.testid = "pixi-canvas";
  app.canvas.style.transformOrigin = "0 0";
  app.canvas.style.position = "absolute";
  host.style.overflow = "hidden";
  host.appendChild(app.canvas);
  return app;
}
