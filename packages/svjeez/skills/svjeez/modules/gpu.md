# `@svjeez/gpu`

Show svjeez scenes as TypeGPU textures in a 3D scene that stay sharp at any camera distance and angle: each frame redraws only the part on screen, at the density it is seen, with `drawList()` and `svjeez/canvas`.

## Setup

```sh
npm install @svjeez/gpu svjeez typegpu @typegpu/kit
```

- Browser only: it draws with OffscreenCanvas 2D and uploads with WebGPU.
- `typegpu` and `@typegpu/kit` are peers, so the app and the textures share one TypeGPU root and device.

## Mental model

- **Panel or tile:** a `panel` shows the scene once on a quad (a sheet on a wall, a rug); a `tile` repeats it over quads (wallpaper, floorboards) and takes the world size of one repeat.
- **Once a frame:** `texture.update({ viewProjection, viewport, t, quads })` clips each quad to the frustum, picks the visible window and its density, and redraws only when that or `t` changed. Leave `t` out for a still scene.
- **Shader side:** `texture.sample(uv)` gives the scene's premultiplied color for uv 0 to 1 (a tile repeats past it). Call it from a fragment shader in uniform control flow, and bind `texture.bindGroup` (read it each frame; it changes when the texture regrows). Every texture shares `texture.layout` and `sample`, so one pipeline draws them all.
- **Budget:** `budget(textures, { ms })` after the updates coarsens the farthest texture when drawing costs more than `ms` a frame and sharpens the nearest when well under. `texture.quality` (0.3 to 1) is the knob it turns.

## API map

| Export | Summary |
|---|---|
| `vectorTexture(root, scene, options)` | Resolves a `VectorTexture` once fonts and images load. Options: `{ kind: "panel", fallback? }` or `{ kind: "tile", tile: [w, h], repeat? }`, plus `scheme?` and `bake?` (whole scene at that many texels, camera ignored). |
| `texture.update(view)` | Returns `{ visible, distance, drawMs, uploadMs, size, capacity }`. |
| `budget(textures, { ms })` | Returns the smoothed ms the textures cost together. |

The gallery in `examples/gpu-gallery` (in the svjeez repo) puts sheets, rugs and room tiles together.
