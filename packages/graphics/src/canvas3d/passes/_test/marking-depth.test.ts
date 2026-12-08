/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Adrian G. <140566147+Addey34@users.noreply.github.com>
 */

import { describe, expect, it } from 'vitest';
import type { Scene } from '../../../gl/scene.js';
import type { Texture } from '../../../gl/texture.js';
import { MarkingPass } from '../marking.js';

// Exercise the depth-selection policy without allocating render targets.
const pass = Object.create(MarkingPass.prototype) as MarkingPass;
const props = { marking: { transparentThreshold: 0.5 } } as Parameters<MarkingPass['getSceneDepth']>[1];
const opaque = {} as Texture;
const transparent = {} as Texture;

function scene(markerAverage: number, opacityAverage = 1, transparencyMin = 1, volumes = false) {
  return {
    markerAverage,
    opacityAverage,
    transparencyMin,
    volumes: { renderables: volumes ? [{}] : [] },
  } as unknown as Scene;
}

describe('marking scene depth reuse', () => {
  it('does not reuse shifted scene depth when all objects are marked', () => {
    expect(pass['getSceneDepth'](scene(1), props, opaque, null, false, true)).toBeNull();
  });

  it('retains unshifted scene depth reuse when all objects are marked', () => {
    expect(pass['getSceneDepth'](scene(1), props, opaque, null, false, false)).toEqual({
      opaque,
      transparent: null,
    });
  });

  it('retains shifted depth reuse for partial marking without dimming', () => {
    expect(pass['getSceneDepth'](scene(0.5), props, opaque, null, false, true)).toEqual({
      opaque,
      transparent: null,
    });
  });

  it('does not reuse shifted depth for dimming', () => {
    expect(pass['getSceneDepth'](scene(0.5), props, opaque, null, true, true)).toBeNull();
  });

  it('requires the transparent depth layer where transparent objects hide marking', () => {
    const s = scene(0.5, 0.8, 0.2);
    expect(pass['getSceneDepth'](s, props, opaque, null, false, true)).toBeNull();
    expect(pass['getSceneDepth'](s, props, opaque, transparent, false, true)).toEqual({ opaque, transparent });
  });

  it('does not reuse unavailable opaque depth or depth missing direct volumes', () => {
    expect(pass['getSceneDepth'](scene(0.5), props, null, null, false, false)).toBeNull();
    expect(pass['getSceneDepth'](scene(0.5, 1, 1, true), props, opaque, null, false, false)).toBeNull();
  });
});
