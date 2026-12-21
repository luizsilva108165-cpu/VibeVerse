import type { EffectPlatformCompatibility, UnifiedEffectItem } from './EffectTypes';

/**
 * Honest cross-platform compatibility descriptor for Android WebView,
 * iOS WKWebView, HarmonyOS ArkWeb, and Desktop browsers.
 */
export function getEffectPlatformCompatibility(
  item: UnifiedEffectItem
): EffectPlatformCompatibility {
  if (item.kind === 'none') {
    return {
      androidWebView: 'supported',
      iosWkWebView: 'supported',
      harmonyArkWeb: 'supported',
      desktopWeb: 'supported',
      notes: 'Sem processamento extra além da captura padrão do sensor.',
    };
  }

  if (item.kind === 'filter' || item.kind === 'video-fx') {
    return {
      androidWebView: 'supported',
      iosWkWebView: 'supported',
      harmonyArkWeb: 'fallback-2d',
      desktopWeb: 'supported',
      notes:
        'Shader WebGL em GPU com fallback automático para Canvas 2D caso contexto WebGL esteja restrito no ArkWeb.',
    };
  }

  // Landmark-based AR lenses via MediaPipe FaceLandmarker
  return {
    androidWebView: 'supported',
    iosWkWebView: 'supported',
    harmonyArkWeb: 'limited',
    desktopWeb: 'supported',
    notes:
      'Depende de MediaPipe FaceLandmarker (WebAssembly + GPU/CPU). Sem detecção de rosto, degrada silenciosamente sem travar captura.',
  };
}
