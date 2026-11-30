import assert from "node:assert/strict";
import { budget, vectorTexture } from "@svjeez/gpu";

assert.equal(typeof vectorTexture, "function");

const near = { quality: 1, cost: 6, stats: { visible: true, distance: 1 } };
const far = { quality: 1, cost: 6, stats: { visible: true, distance: 9 } };

assert.equal(budget([near, far], { ms: 8 }), 12);
assert.equal(near.quality, 1);
assert.equal(far.quality, 0.9);
