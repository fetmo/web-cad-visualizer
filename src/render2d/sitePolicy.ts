/** Site-mode editing policy (kept out of the component for fast-refresh + tests). */
import type { Feature } from '../core/model.ts';

/**
 * The parcel is the site boundary — deleting it would wipe containment, the grid
 * extent, and all metrics. It is never deletable in site mode.
 */
export function canDeleteSiteFeature(f: Feature): boolean {
  return f.kind !== 'parcel';
}
