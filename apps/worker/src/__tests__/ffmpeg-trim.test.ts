import { describe, it, expect } from 'vitest';
import { computeClipTrims, buildXfadeFilterGraph } from '../lib/ffmpeg';

describe('computeClipTrims', () => {
  it('allocates proportionally when there is ample source and no transition (cut)', () => {
    const plan = computeClipTrims([20, 20, 20], [10, 10, 10], 30, 0);
    const sum = plan.trims.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(30, 1);
    for (const t of plan.trims) expect(t).toBeCloseTo(10, 1);
    expect(plan.padSeconds).toBe(0);
  });

  it('accounts for crossfade overlap: trims sum to target + (n-1)*transitionSeconds', () => {
    const plan = computeClipTrims([20, 20, 20], [10, 10, 10], 15, 0.3);
    const sum = plan.trims.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(15 + 2 * 0.3, 1);
    expect(plan.effectiveContentSeconds).toBeCloseTo(15.6, 5);
  });

  it('clamps a short clip to its real source length and redistributes the shortfall', () => {
    const plan = computeClipTrims([3, 20, 20], [10, 10, 10], 30, 0);
    expect(plan.trims[0]).toBeCloseTo(3, 5); // clamped to source length
    const sum = plan.trims.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(30, 1); // still hits target exactly via redistribution
    expect(plan.trims[1] + plan.trims[2]).toBeCloseTo(27, 1);
  });

  it('reports nonzero padSeconds when total available B-roll is shorter than target', () => {
    const plan = computeClipTrims([5, 5, 5], [10, 10, 10], 30, 0);
    const sum = plan.trims.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(15, 1); // all clamped to their 5s source length
    expect(plan.padSeconds).toBeCloseTo(15, 1); // target duration still guaranteed via padding
  });

  it('handles a single clip', () => {
    const plan = computeClipTrims([40], [10], 30, 0);
    expect(plan.trims).toHaveLength(1);
    expect(plan.trims[0]).toBeCloseTo(30, 1);
    expect(plan.padSeconds).toBe(0);

    const shortPlan = computeClipTrims([10], [10], 30, 0);
    expect(shortPlan.trims[0]).toBeCloseTo(10, 1);
    expect(shortPlan.padSeconds).toBeCloseTo(20, 1);
  });

  it('falls back to equal weighting when hints are missing or invalid', () => {
    const withZeroHints = computeClipTrims([20, 20, 20], [0, 0, 0], 30, 0);
    const withMismatchedHints = computeClipTrims([20, 20, 20], [10, 10], 30, 0); // length mismatch
    for (const plan of [withZeroHints, withMismatchedHints]) {
      expect(plan.trims[0]).toBeCloseTo(plan.trims[1], 1);
      expect(plan.trims[1]).toBeCloseTo(plan.trims[2], 1);
    }
  });

  it('throws on empty clip list', () => {
    expect(() => computeClipTrims([], [], 30, 0)).toThrow();
  });
});

describe('buildXfadeFilterGraph', () => {
  it('builds the exact filter string for a 2-clip crossfade', () => {
    const { filterComplex, outputLabel } = buildXfadeFilterGraph(2, [10, 8], 0.3, 'crossfade');
    expect(filterComplex).toBe('[0:v][1:v]xfade=transition=fade:duration=0.3:offset=9.7[vout]');
    expect(outputLabel).toBe('vout');
  });

  it('builds the exact filter string for a 3-clip slide', () => {
    const { filterComplex, outputLabel } = buildXfadeFilterGraph(3, [6, 6, 6], 0.5, 'slide');
    expect(filterComplex).toBe(
      '[0:v][1:v]xfade=transition=slideleft:duration=0.5:offset=5.5[x1];' +
      '[x1][2:v]xfade=transition=slideleft:duration=0.5:offset=11[vout]',
    );
    expect(outputLabel).toBe('vout');
  });

  it('chains correctly for 4 clips (chain-depth coverage)', () => {
    const { filterComplex } = buildXfadeFilterGraph(4, [5, 5, 5, 5], 0.25, 'crossfade');
    const nodes = filterComplex.split(';');
    expect(nodes).toHaveLength(3);
    expect(nodes[0]).toContain('[0:v][1:v]xfade');
    expect(nodes[0]).toContain('[x1]');
    expect(nodes[1]).toContain('[x1][2:v]xfade');
    expect(nodes[1]).toContain('[x2]');
    expect(nodes[2]).toContain('[x2][3:v]xfade');
    expect(nodes[2]).toContain('[vout]');
  });

  it('throws when fewer than 2 clips are given', () => {
    expect(() => buildXfadeFilterGraph(1, [10], 0.3, 'crossfade')).toThrow();
    expect(() => buildXfadeFilterGraph(0, [], 0.3, 'crossfade')).toThrow();
  });
});
