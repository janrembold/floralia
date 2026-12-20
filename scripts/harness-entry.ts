/** Browser-Bündel für Skripte: derselbe Generator und derselbe Canvas-Renderer wie in der App. */
import { generate } from '../src/engine';
import { geometryHash } from '../src/engine/scene';
import { renderSceneToCanvas } from '../src/render/canvas';
import { computeLayout } from '../src/render/printGeometry';

(globalThis as any).Floralia = { generate, geometryHash, renderSceneToCanvas, computeLayout };
