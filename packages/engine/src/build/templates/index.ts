import type { TemplateDef } from "./kit";
import { HERO_TEMPLATES } from "./heroes";
import { SLIDER_TEMPLATES } from "./sliders";
import { FORMAT_TEMPLATES } from "./formats";

export * from "./kit";

/** Code-built templates (original designs; images come from the user's products/media or bundled placeholder art). */
export const TEMPLATES: TemplateDef[] = [...HERO_TEMPLATES, ...SLIDER_TEMPLATES, ...FORMAT_TEMPLATES];

export function templateById(id: string): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
