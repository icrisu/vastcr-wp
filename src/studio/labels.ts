import { __, _x } from "@wordpress/i18n";

/**
 * Labels for stored values that pickers list as they are ("multiply", "dashed", "truck").
 * Technical names stay in English on purpose: HTML tags, easings, size tokens.
 */
const VALUE_LABELS: Record<string, string> = {
  // Blend modes
  normal: _x("normal", "blend mode", "vastcr"),
  multiply: _x("multiply", "blend mode", "vastcr"),
  screen: _x("screen", "blend mode", "vastcr"),
  overlay: _x("overlay", "blend mode", "vastcr"),
  "soft-light": _x("soft light", "blend mode", "vastcr"),
  difference: _x("difference", "blend mode", "vastcr"),
  // Slide transitions
  none: _x("none", "slide transition", "vastcr"),
  fade: _x("fade", "slide transition", "vastcr"),
  slide: _x("slide", "slide transition", "vastcr"),
  zoom: _x("zoom", "slide transition", "vastcr"),
  wipe: _x("wipe", "slide transition", "vastcr"),
  blur: _x("blur", "slide transition", "vastcr"),
  // Button styles and borders
  solid: _x("solid", "button or border style", "vastcr"),
  outline: _x("outline", "button style", "vastcr"),
  ghost: _x("ghost", "button style", "vastcr"),
  link: _x("link", "button style", "vastcr"),
  dashed: _x("dashed", "border style", "vastcr"),
  dotted: _x("dotted", "border style", "vastcr"),
  // Alignment
  start: _x("start", "alignment", "vastcr"),
  center: _x("center", "alignment", "vastcr"),
  end: _x("end", "alignment", "vastcr"),
  stretch: _x("stretch", "alignment", "vastcr"),
  between: _x("between", "alignment", "vastcr"),
  around: _x("around", "alignment", "vastcr"),
  // Form fields
  email: _x("email", "form field", "vastcr"),
  text: _x("text", "form field", "vastcr"),
  tel: _x("phone", "form field", "vastcr"),
  textarea: _x("long text", "form field", "vastcr"),
  checkbox: _x("checkbox", "form field", "vastcr"),
  // Icons
  check: _x("check", "icon", "vastcr"),
  star: _x("star", "icon", "vastcr"),
  heart: _x("heart", "icon", "vastcr"),
  truck: _x("truck", "icon", "vastcr"),
  shield: _x("shield", "icon", "vastcr"),
  leaf: _x("leaf", "icon", "vastcr"),
  gift: _x("gift", "icon", "vastcr"),
  clock: _x("clock", "icon", "vastcr"),
  arrow: _x("arrow", "icon", "vastcr"),
  sparkle: _x("sparkle", "icon", "vastcr"),
  plus: _x("plus", "icon", "vastcr"),
  x: _x("cross", "icon", "vastcr"),
  // Particles
  snow: _x("Snow", "particles", "vastcr"),
  dust: _x("Dust", "particles", "vastcr"),
  bokeh: _x("Bokeh", "particles", "vastcr"),
  confetti: _x("Confetti", "particles", "vastcr"),
  rain: _x("Rain", "particles", "vastcr"),
  embers: _x("Embers", "particles", "vastcr"),
  stars: _x("Stars", "particles", "vastcr"),
  // Playback switches
  autoplay: __("Autoplay", "vastcr"),
  muted: __("Muted", "vastcr"),
  loop: __("Loop", "vastcr"),
  controls: __("Controls", "vastcr"),
  // Where a version or template came from
  studio: _x("studio", "source", "vastcr"),
  user: _x("user", "source", "vastcr"),
  official: _x("official", "source", "vastcr"),
  imported: _x("imported", "source", "vastcr"),
  cloud: _x("cloud", "source", "vastcr"),
};

export const valueLabel = (value: string): string => VALUE_LABELS[value] ?? value;

/** Names of the page block types. */
const BLOCK_TYPE_LABELS: Record<string, string> = {
  text: __("Text", "vastcr"),
  image: __("Image", "vastcr"),
  video: __("Video", "vastcr"),
  button: __("Button", "vastcr"),
  "product-card": __("Product card", "vastcr"),
  gallery: __("Gallery", "vastcr"),
  divider: __("Divider", "vastcr"),
  spacer: __("Spacer", "vastcr"),
  embed: __("Embed", "vastcr"),
  form: __("Form", "vastcr"),
  accordion: __("Accordion", "vastcr"),
  countdown: __("Countdown", "vastcr"),
  pricing: __("Pricing", "vastcr"),
  testimonial: __("Testimonial", "vastcr"),
  "icon-list": __("Icon list", "vastcr"),
  "add-to-cart": __("Add to cart", "vastcr"),
  container: __("Container", "vastcr"),
  stack: __("Stack", "vastcr"),
  grid: __("Grid", "vastcr"),
};

export const blockTypeLabel = (type: string): string => BLOCK_TYPE_LABELS[type] ?? type;
