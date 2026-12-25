/* Tells a mouse wheel, which moves in steps, from a trackpad, which is already smooth.
   A wheel reports whole multiples of 120, or lines instead of pixels. One fine movement marks
   the whole gesture as a trackpad, because its larger movements can look like a step. */
export function steppedWheel(gap = 400) {
  let fineUntil = -Infinity;
  return (e) => {
    const step =
      e.deltaMode !== 0 || (!e.deltaX && !!e.wheelDeltaY && Math.abs(e.wheelDeltaY) % 120 === 0);
    if (!step || e.timeStamp < fineUntil) {
      fineUntil = e.timeStamp + gap;
      return false;
    }
    return true;
  };
}
