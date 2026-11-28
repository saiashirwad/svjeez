/** Check authored seconds before capturing a page or laying out its states. */
export const checkTiming = (
  { duration, hold }: { readonly duration?: number; readonly hold?: number },
  where: string,
): void => {
  if (duration !== undefined && !(Number.isFinite(duration) && duration > 0)) {
    throw new Error(`${where} needs a positive, finite duration, got ${duration}.`);
  }

  if (hold !== undefined && !(Number.isFinite(hold) && hold >= 0)) {
    throw new Error(`${where} needs a finite hold of 0 or more, got ${hold}.`);
  }
};
