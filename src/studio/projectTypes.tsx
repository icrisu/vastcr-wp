import { BookOpen, PanelsTopLeft, Clapperboard, GalleryHorizontalEnd, Camera as Instagram, LayoutTemplate, Megaphone, MousePointerClick, ShoppingBag } from "lucide-react";
import type { VProjectType } from "@vastcr/engine/core";

export const PROJECT_TYPES: { type: VProjectType; name: string; desc: string; icon: typeof BookOpen }[] = [
  { type: "page", name: "Page", desc: "A real web page with its own URL: sections, blocks, sliders, A/B tests.", icon: PanelsTopLeft },
  { type: "lookbook", name: "Lookbook", desc: "Editorial scroll story with full-bleed imagery and shoppable hotspots.", icon: BookOpen },
  { type: "landing", name: "Landing page", desc: "Scroll sections with hero, features and calls to action.", icon: LayoutTemplate },
  { type: "slider", name: "Slider", desc: "Animated slides with transitions for any page.", icon: GalleryHorizontalEnd },
  { type: "campaign", name: "Campaign", desc: "A multi-section campaign page built around products.", icon: Megaphone },
  { type: "product_ad", name: "Product ad", desc: "Cinematic product advert for social or video.", icon: ShoppingBag },
  { type: "social", name: "Social creative", desc: "Square, portrait and story formats for Instagram, Facebook and TikTok.", icon: Instagram },
  { type: "video", name: "Video", desc: "Timeline-driven video exported in the browser.", icon: Clapperboard },
  { type: "interactive", name: "Interactive", desc: "Free-form interactive experience.", icon: MousePointerClick },
];

export function typeMeta(type: VProjectType) {
  return PROJECT_TYPES.find((t) => t.type === type) ?? PROJECT_TYPES[0];
}
