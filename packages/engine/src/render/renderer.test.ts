import { describe, expect, it } from 'vitest';

import { createGridAtlas } from './atlas';
import { type Context2DLike, createCanvas2DRenderer, type TintBuffer } from './renderer';

type Call = readonly [string, ...unknown[]];

/**
 * A context that records calls; `drawImage` and `fillRect` also record the opacity they drew
 * with.
 */
function createFakeContext() {
  const calls: Call[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push([name, ...args]);
    };
  const context: Context2DLike<string> = {
    setTransform: record('setTransform'),
    clearRect: record('clearRect'),
    fillRect(...args) {
      calls.push(['fillRect', ...args, { alpha: context.globalAlpha }]);
    },
    fillText: record('fillText'),
    drawImage(...args) {
      calls.push(['drawImage', ...args, { alpha: context.globalAlpha }]);
    },
    fillStyle: '',
    globalAlpha: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    globalCompositeOperation: 'source-over',
  };
  return { context, calls };
}

/** A tint buffer whose context records what it drew with: the opacity and the compositing. */
function createFakeTintBuffer() {
  const calls: Call[] = [];
  const sizes: (readonly [number, number])[] = [];
  const drawnWith = () => ({
    alpha: context.globalAlpha,
    composite: context.globalCompositeOperation,
  });
  const context: Context2DLike<string> = {
    setTransform: (...args: unknown[]) => calls.push(['setTransform', ...args]),
    clearRect: (...args: unknown[]) => calls.push(['clearRect', ...args]),
    fillRect: (...args: unknown[]) => calls.push(['fillRect', ...args, drawnWith()]),
    fillText: () => undefined,
    drawImage: (...args: unknown[]) => calls.push(['drawImage', ...args, drawnWith()]),
    fillStyle: '',
    globalAlpha: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    globalCompositeOperation: 'source-over',
  };
  const buffer: TintBuffer<string> = {
    context,
    image: 'buffer',
    ensureSize(width, height) {
      sizes.push([width, height]);
    },
  };
  return { buffer, context, calls, sizes };
}

const ATLAS = createGridAtlas('sheet', { frameWidth: 50, frameHeight: 40, frames: 4 });

describe('createCanvas2DRenderer', () => {
  it('starts a frame with the scale transform and a clear of the play area', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 1280, height: 720, scale: 2 });

    renderer.beginFrame();

    expect(calls).toEqual([
      ['setTransform', 2, 0, 0, 2, 0, 0],
      ['clearRect', 0, 0, 1280, 720],
    ]);
    expect([renderer.width, renderer.height]).toEqual([1280, 720]);
  });

  it('clears the whole play area, then looks through the camera of the frame', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 100, height: 100, scale: 2 });

    renderer.beginFrame({ x: 10, y: -5, angle: 0, zoom: 1 });
    // A quarter turn about the center at (50, 50): the top-left corner goes to the top right.
    renderer.beginFrame({ x: 0, y: 0, angle: Math.PI / 2, zoom: 1 });
    // Twice the size about the center: the top-left corner goes to (-50, -50).
    renderer.beginFrame({ x: 0, y: 0, angle: 0, zoom: 2 });

    const transforms = calls
      .filter(([name]) => name === 'setTransform')
      .map((call) => call.slice(1).map((value) => Math.round(Number(value) * 1e9) / 1e9 + 0));
    expect(transforms).toEqual([
      [2, 0, 0, 2, 0, 0],
      [2, 0, 0, 2, 20, -10],
      [2, 0, 0, 2, 0, 0],
      [0, 2, -2, 0, 200, 0],
      [2, 0, 0, 2, 0, 0],
      [4, 0, 0, 4, -100, -100],
    ]);
    expect(calls.filter(([name]) => name === 'clearRect')).toHaveLength(3);
  });

  it('keeps the plain transform for a still camera', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 100, height: 100 });

    renderer.beginFrame({ x: 0, y: 0, angle: 0, zoom: 1 });

    expect(calls.filter(([name]) => name === 'setTransform')).toEqual([
      ['setTransform', 1, 0, 0, 1, 0, 0],
    ]);
  });

  it('draws a frame of an atlas at its own size or at the given size', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 1280, height: 720 });
    renderer.beginFrame();

    renderer.drawSprite(ATLAS, 2, 100, 200);
    renderer.drawSprite(ATLAS, 0, 10, 20, { width: 25, height: 20 });

    expect(calls.slice(2)).toEqual([
      ['drawImage', 'sheet', 100, 0, 50, 40, 100, 200, 50, 40, { alpha: 1 }],
      ['drawImage', 'sheet', 0, 0, 50, 40, 10, 20, 25, 20, { alpha: 1 }],
    ]);
    expect(renderer.endFrame()).toEqual({ sprites: 2, culled: 0 });
  });

  it('snaps positions to whole device pixels', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 1280, height: 720, scale: 2 });
    renderer.beginFrame();

    renderer.drawSprite(ATLAS, 0, 10.3, 20.8);

    // At scale 2 a logical pixel has two device pixels: 10.3 -> 10.5 and 20.8 -> 21.
    expect(calls.at(-1)?.slice(6, 8)).toEqual([10.5, 21]);
  });

  it('snaps both edges of a sprite to whole device pixels, so its size is whole too (#283)', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 1280, height: 720, scale: 1.5 });
    renderer.beginFrame();

    renderer.drawSprite(ATLAS, 0, 10.2, 20.6, { width: 20.3, height: 9.9 });

    // At scale 1.5: the left edge 15.3 -> 15 device pixels, the right one 45.75 -> 46, so the
    // sprite is 31 device pixels wide; the top 30.9 -> 31, the bottom 45.75 -> 46, 15 high.
    const [x, y, width, height] = (calls.at(-1)?.slice(6, 10) ?? []).map(
      (value) => Math.round(Number(value) * 1.5 * 1e9) / 1e9,
    );
    expect([x, y, width, height]).toEqual([15, 31, 31, 15]);
  });

  it('snaps both edges of a rectangle, and culls one outside the play area (#283)', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 100, height: 100, scale: 2 });
    renderer.beginFrame();

    renderer.fillRect(10.3, 20.2, 5.4, 4.6, '#fff');
    renderer.fillRect(100, 0, 10, 10, '#fff');
    renderer.fillRect(-10, 0, 10, 10, '#fff');
    renderer.fillRect(0, -10, 10, 10, '#fff');
    renderer.fillRect(0, 100, 10, 10, '#fff');

    // At scale 2: 20.6 -> 21 and 31.4 -> 31 device pixels across, 40.4 -> 40 and 49.6 -> 50 down.
    expect(calls.filter(([name]) => name === 'fillRect')).toEqual([
      ['fillRect', 10.5, 20, 5, 5, { alpha: 1 }],
    ]);
    expect(renderer.endFrame()).toEqual({ sprites: 0, culled: 4 });
  });

  it('leaves the canvas uncleared for a frame that paints every pixel of it (#283)', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 100, height: 100, scale: 2 });

    renderer.beginFrame(undefined, { clear: false });
    renderer.beginFrame({ x: 10, y: 0, angle: 0, zoom: 1 }, { clear: false });

    expect(calls.filter(([name]) => name === 'clearRect')).toEqual([]);
    expect(calls.filter(([name]) => name === 'setTransform')).toHaveLength(3);
  });

  it('culls sprites entirely outside the play area and counts them', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 100, height: 100 });
    renderer.beginFrame();

    renderer.drawSprite(ATLAS, 0, 100, 0);
    renderer.drawSprite(ATLAS, 0, -50, 0);
    renderer.drawSprite(ATLAS, 0, 0, 100);
    renderer.drawSprite(ATLAS, 0, 0, -40);
    renderer.drawSprite(ATLAS, 0, -49, -39);

    expect(calls.filter(([name]) => name === 'drawImage')).toHaveLength(1);
    expect(renderer.endFrame()).toEqual({ sprites: 1, culled: 4 });
    renderer.beginFrame();
    expect(renderer.endFrame()).toEqual({ sprites: 0, culled: 0 });
  });

  it('draws with the given opacity and restores full opacity afterwards', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 1280, height: 720 });
    renderer.beginFrame();

    renderer.drawSprite(ATLAS, 1, 0, 0, { alpha: 0.5 });

    expect(calls.at(-1)?.at(-1)).toEqual({ alpha: 0.5 });
    expect(context.globalAlpha).toBe(1);
  });

  it('tints a sprite on the tint buffer, in device pixels, and draws the buffer in its place', () => {
    const { context, calls } = createFakeContext();
    const tint = createFakeTintBuffer();
    const renderer = createCanvas2DRenderer(context, {
      width: 1280,
      height: 720,
      scale: 2,
      tintBuffer: tint.buffer,
    });
    renderer.beginFrame();

    renderer.drawSprite(ATLAS, 1, 10, 20, {
      width: 25,
      height: 20,
      tint: '#fff',
      tintAmount: 0.75,
    });

    expect(tint.sizes).toEqual([[50, 40]]);
    expect(tint.calls).toEqual([
      ['setTransform', 1, 0, 0, 1, 0, 0],
      ['clearRect', 0, 0, 50, 40],
      ['drawImage', 'sheet', 50, 0, 50, 40, 0, 0, 50, 40, { alpha: 1, composite: 'source-over' }],
      ['fillRect', 0, 0, 50, 40, { alpha: 0.75, composite: 'source-atop' }],
    ]);
    expect(tint.context).toMatchObject({
      fillStyle: '#fff',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
    });
    expect(calls.at(-1)).toEqual([
      'drawImage',
      'buffer',
      0,
      0,
      50,
      40,
      10,
      20,
      25,
      20,
      { alpha: 1 },
    ]);
    expect(renderer.endFrame()).toEqual({ sprites: 1, culled: 0 });
  });

  it('draws a sprite as it is without a tint, a tint amount or a tint buffer', () => {
    const tint = createFakeTintBuffer();
    const withBuffer = createFakeContext();
    const withoutBuffer = createFakeContext();
    const buffered = createCanvas2DRenderer(withBuffer.context, {
      width: 100,
      height: 100,
      tintBuffer: tint.buffer,
    });
    const plain = createCanvas2DRenderer(withoutBuffer.context, { width: 100, height: 100 });

    buffered.drawSprite(ATLAS, 0, 0, 0);
    buffered.drawSprite(ATLAS, 0, 0, 0, { tint: '#fff', tintAmount: 0 });
    buffered.drawSprite(ATLAS, 0, 200, 0, { tint: '#fff' });
    plain.drawSprite(ATLAS, 0, 0, 0, { tint: '#fff' });

    expect(tint.calls).toEqual([]);
    expect(withBuffer.calls.map((call) => call[1])).toEqual(['sheet', 'sheet']);
    expect(withoutBuffer.calls.map((call) => call[1])).toEqual(['sheet']);
  });

  it('rejects a frame the atlas does not have', () => {
    const renderer = createCanvas2DRenderer(createFakeContext().context, {
      width: 10,
      height: 10,
    });

    expect(() => {
      renderer.drawSprite(ATLAS, 4, 0, 0);
    }).toThrow(/frame 4 is outside an atlas of 4/);
  });

  it('fills rectangles and draws text with a style', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 1280, height: 720 });

    renderer.fillRect(1, 2, 3, 4, '#c0392b');
    expect(context.fillStyle).toBe('#c0392b');
    renderer.drawText('Score 5', 20, 30, { font: '24px system-ui', color: 'white' });
    expect(context).toMatchObject({
      fillStyle: 'white',
      font: '24px system-ui',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    });
    renderer.drawText('Paused', 640, 360, {
      font: '48px system-ui',
      color: 'white',
      align: 'center',
      baseline: 'middle',
    });

    expect(calls).toEqual([
      ['fillRect', 1, 2, 3, 4, { alpha: 1 }],
      ['fillText', 'Score 5', 20, 30],
      ['fillText', 'Paused', 640, 360],
    ]);
    expect([context.textAlign, context.textBaseline]).toEqual(['center', 'middle']);
  });

  it('fills a rectangle with the given opacity and restores full opacity afterwards', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 1280, height: 720 });

    renderer.fillRect(1, 2, 3, 4, '#fff', 0.25);
    renderer.fillRect(1, 2, 3, 4, '#fff', 1);

    expect(calls).toEqual([
      ['fillRect', 1, 2, 3, 4, { alpha: 0.25 }],
      ['fillRect', 1, 2, 3, 4, { alpha: 1 }],
    ]);
    expect(context.globalAlpha).toBe(1);
  });

  it('uses a new scale from the next frame and rejects invalid scales', () => {
    const { context, calls } = createFakeContext();
    const renderer = createCanvas2DRenderer(context, { width: 10, height: 10 });

    renderer.setScale(1.5);
    renderer.beginFrame();

    expect(calls[0]).toEqual(['setTransform', 1.5, 0, 0, 1.5, 0, 0]);
    expect(() => {
      renderer.setScale(0);
    }).toThrow(RangeError);
    expect(() =>
      createCanvas2DRenderer(context, { width: 10, height: 10, scale: Infinity }),
    ).toThrow(RangeError);
  });
});
