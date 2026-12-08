/** True when a position update moved the member from inside the room to outside it, so the exit is reported at once. */
export function walkedOut(wasInside: boolean, nowInside: boolean): boolean {
  return wasInside && !nowInside
}
