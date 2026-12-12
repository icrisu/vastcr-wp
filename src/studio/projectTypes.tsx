import { __ } from "@wordpress/i18n";
import { BookOpen, PanelsTopLeft, Clapperboard, GalleryHorizontalEnd, Camera as Instagram, LayoutTemplate, Megaphone, MousePointerClick, ShoppingBag } from "lucide-react";
import type { VProjectType } from "@vastcr/engine/core";

export const PROJECT_TYPES: { type: VProjectType; name: string; desc: string; icon: typeof BookOpen }[] = [
  { type: "page", name: __("Page", "vastcr"), desc: __("A real web page with its own URL: sections, blocks, sliders, A/B tests.", "vastcr"), icon: PanelsTopLeft },
  { type: "lookbook", name: __("Lookbook", "vastcr"), desc: __("Editorial scroll story with full-bleed imagery and shoppable hotspots.", "vastcr"), icon: BookOpen },
  { type: "landing", name: __("Landing page", "vastcr"), desc: __("Scroll sections with hero, features and calls to action.", "vastcr"), icon: LayoutTemplate },
  { type: "slider", name: __("Slider", "vastcr"), desc: __("Animated slides with transitions for any page.", "vastcr"), icon: GalleryHorizontalEnd },
  { type: "campaign", name: __("Campaign", "vastcr"), desc: __("A multi-section campaign page built around products.", "vastcr"), icon: Megaphone },
  { type: "product_ad", name: __("Product ad", "vastcr"), desc: __("Cinematic product advert for social or video.", "vastcr"), icon: ShoppingBag },
  { type: "social", name: __("Social creative", "vastcr"), desc: __("Square, portrait and story formats for Instagram, Facebook and TikTok.", "vastcr"), icon: Instagram },
  { type: "video", name: __("Video", "vastcr"), desc: __("Timeline-driven video exported in the browser.", "vastcr"), icon: Clapperboard },
  { type: "interactive", name: __("Interactive", "vastcr"), desc: __("Free-form interactive experience.", "vastcr"), icon: MousePointerClick },
];

export function typeMeta(type: VProjectType) {
  return PROJECT_TYPES.find((t) => t.type === type) ?? PROJECT_TYPES[0];
}
