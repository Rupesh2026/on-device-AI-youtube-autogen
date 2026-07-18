import { describe, it, expect } from 'vitest';
import { computeCaptionMetrics, buildAssStyleLine, CAPTION_STYLES } from '../lib/ffmpeg';

describe('computeCaptionMetrics', () => {
  it('sizes shorts (1080x1920) captions bigger in absolute pixels than youtube (1920x1080), both ~3% of their own height', () => {
    const shorts = computeCaptionMetrics(1080, 1920, 'shorts');
    const youtube = computeCaptionMetrics(1920, 1080, 'youtube');
    expect(shorts.fontSize).toBeGreaterThan(youtube.fontSize); // taller frame -> bigger absolute px
    expect(shorts.fontSize / 1920).toBeCloseTo(0.03, 2);
    expect(youtube.fontSize / 1080).toBeCloseTo(0.03, 2);
  });

  it('gives shorts a much larger bottom clearance ratio than youtube (platform UI safe zone)', () => {
    const shorts = computeCaptionMetrics(1080, 1920, 'shorts');
    const youtube = computeCaptionMetrics(1920, 1080, 'youtube');
    expect(shorts.marginV / 1920).toBeCloseTo(0.18, 2);
    expect(youtube.marginV / 1080).toBeCloseTo(0.07, 2);
    // Shorts needs meaningfully more bottom clearance than youtube, in absolute pixels too
    expect(shorts.marginV).toBeGreaterThan(youtube.marginV);
  });

  it('scales outline and shadow relative to font size', () => {
    const metrics = computeCaptionMetrics(1080, 1920, 'shorts');
    expect(metrics.outline).toBeGreaterThan(0);
    expect(metrics.outline).toBeLessThan(metrics.fontSize);
    expect(metrics.shadow).toBeLessThan(metrics.outline);
  });

  it('never returns a fontSize/marginV below sane floors at tiny resolutions', () => {
    const tiny = computeCaptionMetrics(160, 90, 'youtube');
    expect(tiny.fontSize).toBeGreaterThanOrEqual(12);
    expect(tiny.marginV).toBeGreaterThanOrEqual(tiny.fontSize);
  });

  it('produces small captions relative to frame width (not overwhelming the frame)', () => {
    const shorts = computeCaptionMetrics(1080, 1920, 'shorts');
    const youtube = computeCaptionMetrics(1920, 1080, 'youtube');
    // "small" — font height should be a modest fraction of the frame, well under 10%
    expect(shorts.fontSize / 1920).toBeLessThan(0.1);
    expect(youtube.fontSize / 1080).toBeLessThan(0.1);
  });
});

describe('buildAssStyleLine', () => {
  it('produces a well-formed 23-field Style line for every preset', () => {
    for (const key of Object.keys(CAPTION_STYLES) as Array<keyof typeof CAPTION_STYLES>) {
      const metrics = computeCaptionMetrics(1080, 1920, 'shorts');
      const line = buildAssStyleLine(CAPTION_STYLES[key], metrics);
      expect(line.split(',')).toHaveLength(23);
      expect(line.startsWith('Style: Default,')).toBe(true);
    }
  });

  it('keeps Alignment at bottom-center (2) for every preset', () => {
    const metrics = computeCaptionMetrics(1920, 1080, 'youtube');
    for (const key of Object.keys(CAPTION_STYLES) as Array<keyof typeof CAPTION_STYLES>) {
      const fields = buildAssStyleLine(CAPTION_STYLES[key], metrics).replace('Style: Default,', '').split(',');
      expect(fields[17]).toBe('2'); // Alignment field
    }
  });

  it('bold_box uses BorderStyle=3, opaque BackColour, and zero shadow', () => {
    const metrics = computeCaptionMetrics(1080, 1920, 'shorts');
    const fields = buildAssStyleLine(CAPTION_STYLES.bold_box, metrics).replace('Style: Default,', '').split(',');
    // fields (after stripping "Style: Default,"): Fontname[0],Fontsize[1],Primary[2],
    // Secondary[3],Outline[4],Back[5],Bold[6],Italic[7],Underline[8],StrikeOut[9],
    // ScaleX[10],ScaleY[11],Spacing[12],Angle[13],BorderStyle[14],Outline[15],
    // Shadow[16],Alignment[17],MarginL[18],MarginR[19],MarginV[20],Encoding[21]
    expect(fields[2]).toBe('&H00FFFFFF');  // PrimaryColour
    expect(fields[5]).toBe('&H00000000');  // BackColour — opaque black box
    expect(fields[14]).toBe('3');          // BorderStyle
    expect(fields[16]).toBe('0');          // Shadow
  });

  it('bold_yellow uses correct BGR-order yellow and a thicker outline than clean_white', () => {
    const metrics = computeCaptionMetrics(1080, 1920, 'shorts');
    const yellowFields = buildAssStyleLine(CAPTION_STYLES.bold_yellow, metrics).replace('Style: Default,', '').split(',');
    const cleanFields  = buildAssStyleLine(CAPTION_STYLES.clean_white, metrics).replace('Style: Default,', '').split(',');
    expect(yellowFields[2]).toBe('&H0000FFFF'); // PrimaryColour
    expect(Number(yellowFields[15])).toBeGreaterThan(Number(cleanFields[15])); // Outline field
  });

  it('clean_white uses a black OutlineColour and white PrimaryColour', () => {
    const metrics = computeCaptionMetrics(1920, 1080, 'youtube');
    const fields = buildAssStyleLine(CAPTION_STYLES.clean_white, metrics).replace('Style: Default,', '').split(',');
    expect(fields[2]).toBe('&H00FFFFFF'); // PrimaryColour
    expect(fields[4]).toBe('&H00000000'); // OutlineColour
  });

  it('uses the Fontsize passed in via metrics, not a hardcoded value', () => {
    const smallMetrics = computeCaptionMetrics(320, 180, 'youtube');
    const largeMetrics = computeCaptionMetrics(1920, 1080, 'youtube');
    const smallLine = buildAssStyleLine(CAPTION_STYLES.clean_white, smallMetrics);
    const largeLine = buildAssStyleLine(CAPTION_STYLES.clean_white, largeMetrics);
    expect(smallLine.split(',')[2]).toBe(String(smallMetrics.fontSize));
    expect(largeLine.split(',')[2]).toBe(String(largeMetrics.fontSize));
    expect(smallMetrics.fontSize).not.toBe(largeMetrics.fontSize);
  });
});
