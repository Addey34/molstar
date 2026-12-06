#!/usr/bin/env python3
"""Transient fork-only readout of the exact Canvas3D.wantsFrames predicates."""
from pathlib import Path
p = Path("packages/graphics/src/canvas3d/canvas3d.ts")
s = p.read_text()
old = """      get wantsFrames() {
        return wantsFrames();
      },"""
new = """      get wantsFrames() {
        const result = wantsFrames();
        const sink = (globalThis as typeof globalThis & { __molstarLab031?: (s: Record<string, unknown>) => void }).__molstarLab031;
        if (sink) sink({
          contextLost: isContextLost || graphics.isContextLost,
          drawPaused,
          forceNextRender, forceDrawAfterAllCommited, cameraReset: cameraReset.requested, resizeRequested,
          outputFrameRequested, marksPending: marks.pending, sceneNeedsCommit: scene.needsCommit,
          cameraTransition: camera.transition.inTransition, controlsAnimating: controls.isAnimating,
          controlsMoving: controls.isMoving, isActivelyInteracting, xr: !!graphics.xr.session,
          animation: renderer.props.enableAnimation && scene.hasAnimation,
          accumulationPending: !lastPlanned && isAccumulating(),
          markingOwned: passes.lastView === history,
          markingNeedsMore: passes.draw.marking.needsMoreSamples,
          markingCanRedraw: passes.draw.marking.canRedraw,
          propsPreparing, commitHolding, hiZPending: hiZ.isPending, interactionPending: interactionHelper.isPending,
        });
        return result;
      },"""
if s.count(old) != 1:
    raise SystemExit("Canvas3D instrumentation anchor missing or ambiguous")
p.write_text(s.replace(old, new))
