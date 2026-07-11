/**
 * The bundled fictional sample, loaded through the schema gate so the app boots
 * with something to render. Purely for the demo/dev experience — the sample is
 * the acceptance fixture (CONCEPT.md §14) and contains no real-world references.
 */
import rawLocalSample from '../../examples/sample-site/local.json';
import { parseScene } from '../core/schema.ts';
import type { SceneModel } from '../core/model.ts';

/** The local (CRS-less) sample site as a validated `SceneModel`. */
export const sampleLocalScene: SceneModel = parseScene(rawLocalSample);
