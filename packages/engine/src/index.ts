/**
 * Headless public API of the engine package: compiles without the DOM lib, so the game and the
 * server can import it. The DOM adapters are in `@buzzkill/engine/browser`. Deep imports into
 * `src/` are not allowed.
 */
export {
  type AssetDecoders,
  type AssetEntry,
  type AssetFailure,
  type AssetFailureReason,
  type AssetKind,
  AssetLoadError,
  type AssetLoadResult,
  type AssetManifest,
  loadAssets,
  type LoadAssetsOptions,
  type LoadedAssets,
  type LoadProgress,
} from './assets/loader';
export {
  type AudioBufferSourceLike,
  type AudioContextLike,
  type AudioMixer,
  type AudioMixerOptions,
  type AudioNodeLike,
  type AudioParamLike,
  type AutomatedParamLike,
  createAudioMixer,
  type DuckOptions,
  type GainNodeLike,
  type MediaElementLike,
  type PlayOptions,
  type StereoPannerLike,
  type VolumeGroup,
} from './audio/mixer';
export {
  applyCanvasFit,
  type CanvasFit,
  type CanvasFitOptions,
  type CanvasLike,
  computeCanvasFit,
  fitContain,
  type Size,
} from './canvas/fit-canvas';
export { type Aabb, aabbOverlaps, boxesOverlap } from './collision/aabb';
export {
  createSpatialHash,
  type SpatialHash,
  type SpatialHashOptions,
} from './collision/spatial-hash';
export { createEventBus, type EventBus, type EventListener } from './events/event-bus';
export { createFnv1a, type Fnv1a } from './hash/fnv1a';
export {
  type ActionInput,
  createActionInput,
  type InputSnapshot,
  isActionDown,
} from './input/action-input';
export {
  type AxisBinding,
  type GamepadBindings,
  type KeyBindings,
  rebindKey,
} from './input/bindings';
export {
  createFixedTimestep,
  type FixedTimestep,
  type FixedTimestepOptions,
  type FrameAdvance,
} from './loop/fixed-timestep';
export {
  createGameLoop,
  type GameLoop,
  type GameLoopCallbacks,
  type GameLoopHost,
  type GameLoopOptions,
  type GameLoopStatus,
} from './loop/game-loop';
export { clamp } from './math/clamp';
export { createRng, type Rng, type RngState } from './math/rng';
export { cos, sin } from './math/trig';
export {
  createParticleSystem,
  defineParticleBurst,
  type Particle,
  type ParticleBurst,
  type ParticleRange,
  type ParticleSystem,
  type ParticleSystemOptions,
} from './particles/particles';
export { createPool, type Pool, type PoolOptions } from './pool/object-pool';
export {
  createGridAtlas,
  type FrameRect,
  type GridAtlasOptions,
  type SpriteAtlas,
} from './render/atlas';
export {
  type Canvas2DRendererOptions,
  type Context2DLike,
  createCanvas2DRenderer,
  type FrameOptions,
  type Renderer,
  type RenderStats,
  type SpriteOptions,
  type TextStyle,
  type TintBuffer,
} from './render/renderer';
export {
  type Camera,
  coverZoom,
  createScreenShake,
  IDENTITY_CAMERA,
  type ScreenShake,
  type ScreenShakeOptions,
} from './render/screen-shake';
export { createCanvasTintBuffer, type TintCanvas } from './render/tint-buffer';
