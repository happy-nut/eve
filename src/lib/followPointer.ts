export interface Follow {
  move: (e: PointerEvent) => void;
  up: (e: PointerEvent) => void;
  cancel?: (e: PointerEvent) => void;
  holdPageScroll?: boolean;
  /** the press that starts it: what it was on keeps the pointer until it is let go, so a frame or a video in the way
   *  does not take the moves */
  press?: PointerEvent;
  /** the pointer followed, any other finger let be; without it, whichever moves */
  only?: number;
}

export function followPointer({ move, up, cancel = up, holdPageScroll = false, press, only }: Follow): () => void {
  const other = (e: PointerEvent) => only !== undefined && e.pointerId !== only;
  const hold = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
  const off = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('touchmove', hold);
  };
  const onMove = (e: PointerEvent) => { if (!other(e)) move(e); };
  const onUp = (e: PointerEvent) => { if (other(e)) return; off(); up(e); };
  const onCancel = (e: PointerEvent) => { if (other(e)) return; off(); cancel(e); };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  if (holdPageScroll) window.addEventListener('touchmove', hold, { passive: false });
  if (press) (press.currentTarget as Element).setPointerCapture(press.pointerId);
  return off;
}
