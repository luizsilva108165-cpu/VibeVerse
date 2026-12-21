import type { UnifiedEffectItem } from './EffectTypes';
import { getFilterById } from '../../data/filters';
import { getARLensById } from '../../data/arLenses';
import { getEffectById } from '../../data/effects';
import {
  mergeFilterAndAdjustments,
  buildCssFilterString,
} from '../filterEngine';
import type { BeautySettings, StudioAdjustments } from '../../types';

export interface ActiveEffectSelectionPatch {
  filterId: string;
  lensId: string;
  effectId: string;
}

/**
 * Translates a single unified carousel selection into clean, non-conflicting
 * CameraView slots while keeping Beauty Pro intact.
 */
export function resolveUnifiedSelectionPatch(item: UnifiedEffectItem): ActiveEffectSelectionPatch {
  switch (item.kind) {
    case 'none':
      return {
        filterId: 'original',
        lensId: 'ar-none',
        effectId: 'effect-none',
      };
    case 'filter':
      return {
        filterId: item.sourceId,
        lensId: 'ar-none',
        effectId: 'effect-none',
      };
    case 'lens': {
      const lens = getARLensById(item.sourceId);
      return {
        filterId: lens.recommendedFilterId || 'original',
        lensId: item.sourceId,
        effectId: 'effect-none',
      };
    }
    case 'video-fx':
      return {
        filterId: 'original',
        lensId: 'ar-none',
        effectId: item.sourceId,
      };
  }
}

/**
 * Builds the live preview CSS string delegating directly to the existing filterEngine.
 */
export function buildUnifiedPreviewCss(
  filterId: string,
  filterIntensity: number,
  adjustments?: StudioAdjustments,
  beauty?: BeautySettings
): string {
  const preset = getFilterById(filterId);
  const merged = mergeFilterAndAdjustments(preset, filterIntensity, adjustments, beauty);
  return buildCssFilterString(merged);
}

/**
 * Resolves metadata for the active renderer pipeline (delegates to existing engines).
 */
export function inspectActivePipeline(selection: ActiveEffectSelectionPatch) {
  return {
    filter: getFilterById(selection.filterId),
    lens: getARLensById(selection.lensId),
    effect: getEffectById(selection.effectId),
  };
}
