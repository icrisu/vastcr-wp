/** Kept separate from document.ts so dependency-free code can import it without zod. */
export const DOC_SCHEMA = "vastcr.doc/1" as const;
export const TEMPLATE_SCHEMA = "vastcr.template/1" as const;
export const ENGINE_VERSION = "1.0.0";

/** Scene id of the global layers container (doc.globals): layers shown above every scene. */
export const GLOBAL_SCENE_ID = "global" as const;
