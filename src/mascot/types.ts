/** HALO's faces. In its own file, so the app's logic can name a face without loading the drawing. */
export type HaloState = "hello" | "happy" | "explaining" | "quiet" | "listening" | "thinking";

/** Who draws HALO: the cat (the default) or the hooded figure. Either way the assistant is called HALO. */
export type Character = "halo" | "hood";
