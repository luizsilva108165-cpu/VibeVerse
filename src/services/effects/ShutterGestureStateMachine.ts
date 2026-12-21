export type ShutterCarouselGestureMode = 'idle' | 'tap-candidate' | 'dragging';

export interface ShutterGestureState {
  pointerId: number | null;
  startX: number;
  startY: number;
  currentX: number;
  mode: ShutterCarouselGestureMode;
  target: 'center' | 'neighbor' | 'rail';
  targetIndex: number | null;
}

export const DRAG_THRESHOLD_PX = 10;

export function createInitialGestureState(): ShutterGestureState {
  return {
    pointerId: null,
    startX: 0,
    startY: 0,
    currentX: 0,
    mode: 'idle',
    target: 'rail',
    targetIndex: null,
  };
}

export function onGesturePointerDown(
  pointerId: number,
  clientX: number,
  clientY: number,
  target: 'center' | 'neighbor' | 'rail',
  targetIndex: number | null
): ShutterGestureState {
  return {
    pointerId,
    startX: clientX,
    startY: clientY,
    currentX: clientX,
    mode: 'tap-candidate',
    target,
    targetIndex,
  };
}

export function onGesturePointerMove(
  state: ShutterGestureState,
  pointerId: number,
  clientX: number
): ShutterGestureState {
  if (state.pointerId !== pointerId || state.mode === 'idle') return state;
  const dist = Math.abs(clientX - state.startX);
  const nextMode: ShutterCarouselGestureMode =
    dist >= DRAG_THRESHOLD_PX ? 'dragging' : state.mode;
  return {
    ...state,
    currentX: clientX,
    mode: nextMode,
  };
}

export type GestureReleaseAction =
  | { type: 'none' }
  | { type: 'capture' }
  | { type: 'select-index'; index: number }
  | { type: 'snap-drag'; deltaX: number };

export function onGesturePointerUp(
  state: ShutterGestureState,
  pointerId: number,
  clientX: number
): { nextState: ShutterGestureState; action: GestureReleaseAction } {
  if (state.pointerId !== pointerId || state.mode === 'idle') {
    return { nextState: createInitialGestureState(), action: { type: 'none' } };
  }

  const deltaX = clientX - state.startX;
  const absDelta = Math.abs(deltaX);

  // Horizontal swipe ALWAYS switches/snaps effects and NEVER triggers capture!
  if (state.mode === 'dragging' || absDelta >= DRAG_THRESHOLD_PX) {
    return {
      nextState: createInitialGestureState(),
      action: { type: 'snap-drag', deltaX },
    };
  }

  if (state.target === 'center') {
    return {
      nextState: createInitialGestureState(),
      action: { type: 'capture' },
    };
  }

  if (state.target === 'neighbor' && state.targetIndex !== null) {
    return {
      nextState: createInitialGestureState(),
      action: { type: 'select-index', index: state.targetIndex },
    };
  }

  return { nextState: createInitialGestureState(), action: { type: 'none' } };
}
