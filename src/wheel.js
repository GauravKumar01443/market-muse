/* Tells a mouse wheel, which moves in steps, from a trackpad, which is already smooth.
   Returns true for a wheel and false for a trackpad. */
const MAC_STEP = 4.000244140625; // Chrome on a Mac reports each wheel step as a multiple of this
const GAP = 300; // a pause this long, in ms, starts a new gesture

export function wheelKind() {
  let last = -Infinity;
  let kind = null;
  return (e) => {
    if (e.timeStamp - last > GAP) kind = null;
    last = e.timeStamp;
    const steps = Math.abs(e.deltaY) / MAC_STEP;
    const stepped =
      e.deltaMode !== 0 ||
      (!e.deltaX &&
        ((Math.abs(e.wheelDeltaY) >= 120 && e.wheelDeltaY % 120 === 0) ||
          (steps >= 1 &&
            !Number.isInteger(e.deltaY) &&
            Math.abs(steps - Math.round(steps)) < 1e-6)));
    /* the first movement decides, since a fast trackpad movement can look like a step */
    kind ??= stepped;
    return kind;
  };
}
