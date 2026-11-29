# `@svjeez/dev`

A local editor for scenes on Bun: open a scene, turn every constant it is written with, and watch the SVG answer. Each change you keep is a small edit to the scene file. Built on `@svjeez/live`'s `Session`.

## Setup

```sh
bun add -D @svjeez/dev svjeez
```

Needs Bun 1.4 or later.

## Usage

```sh
svjeez-dev scene.ts          # open one scene
svjeez-dev scenes/           # pick scenes from a directory (default: .)
svjeez-dev scene.ts --port 4000
```

- `target`: a scene file, or a directory to pick scenes from.
- `--port`: the port to serve on (default `5173`); the next free one when it is taken.

## When to reach for it

- Tuning a scene's numbers, colors, and timings by hand and keeping the result as source edits.
- For a plain watch-and-preview loop with a scrubber, `svjeez dev scene.ts` from the main CLI is enough.
