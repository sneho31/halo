/** Room under the bottom bar's labels in the design. It already holds the gesture pill, so the phone's inset is not added on top. */
export const PAD = 26;
export const barPad = (inset: number) => Math.max(PAD, inset + 4);
/** The bottom bar's full height on this phone (screens and HALO's bubble keep clear of it). */
export const barHeight = (inset: number) => 96 - PAD + barPad(inset);
/** The same with the ring of the + button, which stands out above the bar. */
export const barAndRing = (inset: number) => barHeight(inset) + 14;
