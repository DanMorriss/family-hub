/**
 * A finger's pointer event, made to have happened `time` ms into its gesture. How fast a finger
 * moves is judged from these times, so a gesture sent all at once has the same speed however busy
 * the machine is.
 */
export function touch(type: string, time: number, init: PointerEventInit): PointerEvent {
  const event = new PointerEvent(type, {
    pointerId: 4,
    pointerType: 'touch',
    isPrimary: true,
    bubbles: true,
    ...init,
  });
  Object.defineProperty(event, 'timeStamp', { value: time });
  return event;
}
