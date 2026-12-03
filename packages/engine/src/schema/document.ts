import { z } from "zod";

/**
 * VASTCR document format, version 1 ("vastcr.doc/1").
 *
 * The canonical, structured representation of a creative project. It is shared by
 * VASTCR Studio, the frontend player, the browser video exporter and VASTCR Cloud's
 * MCP tools. HTML is never canonical: text is a run array, media are asset references.
 *
 * Units: positions and sizes are artboard pixels (each artboard has its own coordinate
 * space); times are milliseconds; angles are degrees; opacity is 0..1.
 */

import { DOC_SCHEMA, GLOBAL_SCENE_ID } from "./constants";
export { DOC_SCHEMA, GLOBAL_SCENE_ID };

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "ids use letters, digits, _ and -");
const color = z.string().regex(/^(#[0-9a-fA-F]{3,8}|transparent|currentColor|var\(--vx-[a-z0-9-]+\))$/, "hex colour, transparent, or a brand token var(--vx-…)");
const shortText = z.string().max(300);
const url = z.string().max(2000).regex(/^(https?:\/\/|\/|#|mailto:|tel:)/, "http(s), relative, anchor, mailto or tel URL");

export const ProjectType = z.enum(["page", "slider", "landing", "lookbook", "social", "product_ad", "video", "campaign", "interactive"]);
export const Presentation = z.enum(["slider", "scroll", "video", "single"]);

export const Artboard = z.object({
  id,
  name: shortText,
  /** Preset key (desktop, tablet, mobile, square, portrait, story, landscape, custom). */
  preset: z.enum(["desktop", "tablet", "mobile", "square", "portrait", "story", "landscape", "custom"]),
  width: z.number().int().min(100).max(8000),
  height: z.number().int().min(100).max(8000),
  /** Responsive artboards apply on the website when the container is at most this wide (px). Base artboard has none. */
  maxContainerWidth: z.number().int().min(200).max(8000).optional(),
});

export const Fill = z.discriminatedUnion("type", [
  z.object({ type: z.literal("none") }),
  z.object({ type: z.literal("solid"), color }),
  z.object({
    type: z.literal("gradient"),
    kind: z.enum(["linear", "radial"]),
    angle: z.number().min(0).max(360).default(180),
    stops: z.array(z.object({ color, at: z.number().min(0).max(1) })).min(2).max(8),
  }),
  z.object({
    type: z.literal("image"),
    assetId: id,
    fit: z.enum(["cover", "contain"]).default("cover"),
    focalX: z.number().min(0).max(1).default(0.5),
    focalY: z.number().min(0).max(1).default(0.5),
    overlay: color.optional(),
  }),
  z.object({ type: z.literal("video"), assetId: id, posterAssetId: id.optional(), overlay: color.optional() }),
]);

export const Frame = z.object({
  x: z.number().min(-20000).max(20000),
  y: z.number().min(-20000).max(20000),
  w: z.number().min(1).max(20000),
  h: z.number().min(1).max(20000),
  rotation: z.number().min(-360).max(360).default(0),
  opacity: z.number().min(0).max(1).default(1),
});

export const TextRun = z.object({
  text: z.string().max(5000),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  color: color.optional(),
  href: url.optional(),
});

export const TextStyle = z.object({
  fontFamily: z.string().max(120).default("Inter"),
  fontSize: z.number().min(4).max(800).default(32),
  fontWeight: z.number().int().min(100).max(900).default(400),
  lineHeight: z.number().min(0.5).max(4).default(1.2),
  letterSpacing: z.number().min(-0.5).max(2).default(0),
  color: color.default("#111111"),
  align: z.enum(["left", "center", "right", "justify"]).default("left"),
  verticalAlign: z.enum(["top", "middle", "bottom"]).default("top"),
  transform: z.enum(["none", "uppercase", "lowercase", "capitalize"]).default("none"),
  italic: z.boolean().default(false),
});

export const Shadow = z.object({ x: z.number(), y: z.number(), blur: z.number().min(0).max(400), spread: z.number().min(-200).max(200).default(0), color });
export const ImageFilter = z.object({
  brightness: z.number().min(0).max(3).default(1),
  contrast: z.number().min(0).max(3).default(1),
  saturate: z.number().min(0).max(3).default(1),
  grayscale: z.number().min(0).max(1).default(0),
  blur: z.number().min(0).max(100).default(0),
});

/** Animatable properties. Values are offsets from the layer's frame except opacity (absolute multiplier). */
export const AnimProperty = z.enum(["x", "y", "scale", "rotate", "opacity", "blur", "clip", "skewX", "rotateY"]);
export const Easing = z.enum([
  "linear",
  "ease",
  "easeIn",
  "easeOut",
  "easeInOut",
  "easeOutCubic",
  "easeInOutCubic",
  "easeOutQuart",
  "easeOutExpo",
  "easeInOutExpo",
  "easeOutBack",
  "spring",
]);
export const Keyframe = z.object({ t: z.number().min(0).max(1), value: z.number().min(-20000).max(20000), easing: Easing.optional() });
export const Track = z.object({ property: AnimProperty, keyframes: z.array(Keyframe).min(1).max(64) });
export const PresetName = z.enum([
  "fadeIn",
  "fadeOut",
  "slideUp",
  "slideDown",
  "slideLeft",
  "slideRight",
  "zoomIn",
  "zoomOut",
  "blurIn",
  "revealLeft",
  "revealUp",
  "rotateIn",
  "kenBurns",
  "float",
  "pulse",
  "flipIn",
  "skewIn",
  "dropIn",
  "maskWipeDown",
  "elasticIn",
  "slideOutUp",
  "zoomOutExit",
  "blurOut",
  "revealOut",
  "sway",
  "breathe",
  "drift",
  "spin",
  "shake",
  "pop",
  "wiggle",
]);

export const Animation = z.object({
  id,
  /** in: entrance, out: exit, loop: repeats, emphasis: one-off accent. */
  kind: z.enum(["in", "out", "loop", "emphasis"]),
  preset: PresetName.optional(),
  /** Preset strength (distance in artboard px for slides, multiplier for zoom…). */
  intensity: z.number().min(0).max(5).default(1),
  start: z.number().min(0).max(600_000),
  duration: z.number().min(16).max(600_000),
  easing: Easing.default("easeOutCubic"),
  iterations: z.number().int().min(1).max(1000).optional(),
  /** Explicit keyframe tracks; when present they replace the preset. */
  tracks: z.array(Track).max(9).optional(),
  /**
   * Text layers only: play this animation per word or letter instead of on the whole box.
   * `stagger` is the delay between units (ms); `typewriter` reveals letters instantly,
   * spread over the duration (preset/tracks are then ignored).
   */
  split: z
    .object({
      by: z.enum(["chars", "words"]),
      stagger: z.number().min(0).max(2000).default(40),
      order: z.enum(["forward", "reverse", "center", "edges", "random"]).default("forward"),
      typewriter: z.boolean().optional(),
    })
    .optional(),
});

export const ProductRef = z.object({
  productId: z.number().int().positive(),
  sku: z.string().max(100).optional(),
  /** Snapshot used when the live product is unavailable (export, other site, deleted product). */
  snapshot: z
    .object({ title: shortText, price: z.string().max(60).optional(), regularPrice: z.string().max(60).optional(), url: url.optional(), imageAssetId: id.optional() })
    .optional(),
});

const LayerBase = {
  id,
  name: shortText,
  hidden: z.boolean().optional(),
  locked: z.boolean().optional(),
  frame: Frame,
  /**
   * Per-artboard overrides (absent fields fall back to the base value scaled to the
   * artboard). fontSize applies to text, buttons and product cards.
   */
  overrides: z.record(id, Frame.partial().extend({ fontSize: z.number().min(4).max(800).optional() })).optional(),
  /** Per-artboard visibility (e.g. hide a decorative layer on mobile). */
  hiddenOn: z.array(id).max(20).optional(),
  animations: z.array(Animation).max(12).default([]),
  /** Scroll parallax factor (-1..1). 0 = none. */
  parallax: z.number().min(-1).max(1).optional(),
  link: z.object({ href: url, newTab: z.boolean().optional() }).optional(),
  /** Accessible label; decorative layers are hidden from assistive technology. */
  a11y: z.object({ label: z.string().max(300).optional(), decorative: z.boolean().optional() }).optional(),
  radius: z.number().min(0).max(2000).optional(),
  shadow: Shadow.optional(),
  blendMode: z.enum(["normal", "multiply", "screen", "overlay", "soft-light", "difference"]).optional(),
  /**
   * Website-only interaction (Studio shows the resting state; video export ignores it).
   * hover: CSS on devices that can hover. cursor: tilt (3D toward the pointer), magnetic
   * (pulled toward a nearby pointer) or depth (moves against the pointer across the stage).
   */
  interact: z
    .object({
      hover: z
        .object({
          scale: z.number().min(0.5).max(2).default(1),
          /** Upward move on hover, base-artboard px. */
          lift: z.number().min(-200).max(200).default(0),
          brightness: z.number().min(0).max(2).default(1),
          shadow: z.boolean().optional(),
          duration: z.number().min(50).max(2000).default(300),
        })
        .optional(),
      cursor: z.object({ kind: z.enum(["tilt", "magnetic", "depth"]), strength: z.number().min(0).max(1).default(0.5) }).optional(),
    })
    .optional(),
};

export const TextLayer = z.object({
  ...LayerBase,
  type: z.literal("text"),
  /** Semantic element on the website. */
  tag: z.enum(["h1", "h2", "h3", "h4", "p", "span", "blockquote"]).default("p"),
  paragraphs: z.array(z.object({ runs: z.array(TextRun).min(1).max(200) })).min(1).max(100),
  style: TextStyle,
  background: Fill.optional(),
  padding: z.number().min(0).max(400).optional(),
});

export const ImageLayer = z.object({
  ...LayerBase,
  type: z.literal("image"),
  assetId: id,
  fit: z.enum(["cover", "contain"]).default("cover"),
  focalX: z.number().min(0).max(1).default(0.5),
  focalY: z.number().min(0).max(1).default(0.5),
  filter: ImageFilter.optional(),
  alt: z.string().max(500).optional(),
});

export const VideoLayer = z.object({
  ...LayerBase,
  type: z.literal("video"),
  assetId: id,
  posterAssetId: id.optional(),
  fit: z.enum(["cover", "contain"]).default("cover"),
  autoplay: z.boolean().default(true),
  muted: z.boolean().default(true),
  loop: z.boolean().default(true),
  controls: z.boolean().default(false),
});

export const ShapeLayer = z.object({
  ...LayerBase,
  type: z.literal("shape"),
  shape: z.enum(["rect", "ellipse", "line", "path"]),
  fill: Fill.default({ type: "solid", color: "#111111" }),
  stroke: z.object({ color, width: z.number().min(0).max(200) }).optional(),
  /** SVG path data in a 0..100 viewBox (shape = "path"). */
  path: z.string().max(10_000).regex(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]*$/).optional(),
});

export const ButtonLayer = z.object({
  ...LayerBase,
  type: z.literal("button"),
  label: z.string().min(1).max(120),
  href: url,
  newTab: z.boolean().optional(),
  variant: z.enum(["solid", "outline", "ghost", "link"]).default("solid"),
  background: color.default("#111111"),
  color: color.default("#ffffff"),
  style: TextStyle.partial().optional(),
});

export const HotspotLayer = z.object({
  ...LayerBase,
  type: z.literal("hotspot"),
  product: ProductRef.optional(),
  label: z.string().max(200).optional(),
  href: url.optional(),
  dotColor: color.default("#ffffff"),
  placement: z.enum(["top", "right", "bottom", "left"]).default("top"),
});

export const ProductCardLayer = z.object({
  ...LayerBase,
  type: z.literal("product-card"),
  product: ProductRef,
  show: z.object({ image: z.boolean().default(true), title: z.boolean().default(true), price: z.boolean().default(true), button: z.boolean().default(true) }).default({ image: true, title: true, price: true, button: true }),
  buttonLabel: z.string().max(60).default("Shop now"),
  theme: z.object({ background: color.default("#ffffff"), color: color.default("#111111"), accent: color.default("#111111") }).default({ background: "#ffffff", color: "#111111", accent: "#111111" }),
  style: TextStyle.partial().optional(),
});

export const GalleryLayer = z.object({
  ...LayerBase,
  type: z.literal("gallery"),
  assetIds: z.array(id).min(1).max(60),
  layout: z.enum(["grid", "masonry", "strip"]).default("grid"),
  columns: z.number().int().min(1).max(8).default(3),
  gap: z.number().min(0).max(200).default(12),
});

/**
 * Ambient effects. Animated kinds (particles, gradientFlow, marquee, filmstrip) are drawn on a
 * <canvas> by one shared, stateless draw(ctx, layer, t) function (src/shared/effects), so Studio,
 * the website and video export show the same frame for the same time. beforeAfter is DOM.
 */
export const EffectFx = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("particles"),
    preset: z.enum(["snow", "dust", "bokeh", "confetti", "rain", "embers", "stars"]),
    /** 1 = the preset's natural amount for a 1440×900 area. */
    density: z.number().min(0.1).max(4).default(1),
    size: z.number().min(0.2).max(4).default(1),
    speed: z.number().min(0).max(4).default(1),
    /** Sideways drift, -1 (left) .. 1 (right). */
    wind: z.number().min(-1).max(1).default(0),
    colors: z.array(color).min(1).max(6),
    seed: z.number().int().min(0).max(1_000_000).default(1),
  }),
  z.object({
    kind: z.literal("gradientFlow"),
    colors: z.array(color).min(2).max(6),
    speed: z.number().min(0).max(4).default(1),
    /** Blob size relative to the box. */
    scale: z.number().min(0.3).max(3).default(1),
    seed: z.number().int().min(0).max(1_000_000).default(1),
  }),
  z.object({
    kind: z.literal("marquee"),
    items: z.array(shortText).min(1).max(20),
    separator: z.string().max(8).default("•"),
    /** Artboard px per second. */
    speed: z.number().min(5).max(2000).default(80),
    direction: z.enum(["left", "right"]).default("left"),
    style: TextStyle,
    /** Band colour behind the text (the strip stays readable when it reflows on mobile). */
    background: color.optional(),
  }),
  z.object({
    kind: z.literal("filmstrip"),
    speed: z.number().min(0).max(2000).default(40),
    direction: z.enum(["left", "right"]).default("left"),
    itemWidth: z.number().min(40).max(4000).default(360),
    gap: z.number().min(0).max(400).default(16),
    radius: z.number().min(0).max(400).default(0),
  }),
  z.object({
    kind: z.literal("beforeAfter"),
    /** Divider position 0..1 from the left (the "after" image shows right of it). */
    position: z.number().min(0).max(1).default(0.5),
    beforeLabel: shortText.optional(),
    afterLabel: shortText.optional(),
    handleColor: color.default("#ffffff"),
  }),
]);

export const EffectLayer = z.object({
  ...LayerBase,
  type: z.literal("effect"),
  /** Images: filmstrip frames in order; beforeAfter uses [before, after]. */
  assetIds: z.array(id).max(40).default([]),
  fx: EffectFx,
});

type LayerT =
  | z.infer<typeof TextLayer>
  | z.infer<typeof EffectLayer>
  | z.infer<typeof ImageLayer>
  | z.infer<typeof VideoLayer>
  | z.infer<typeof ShapeLayer>
  | z.infer<typeof ButtonLayer>
  | z.infer<typeof HotspotLayer>
  | z.infer<typeof ProductCardLayer>
  | z.infer<typeof GalleryLayer>
  | (Omit<z.infer<z.ZodObject<typeof LayerBase>>, never> & { type: "group"; children: LayerT[]; clip?: boolean });

export const GroupLayer: z.ZodType<Extract<LayerT, { type: "group" }>> = z.lazy(() =>
  z.object({ ...LayerBase, type: z.literal("group"), children: z.array(Layer).max(200), clip: z.boolean().optional() }),
) as never;

export const Layer: z.ZodType<LayerT> = z.lazy(() =>
  z.union([TextLayer, ImageLayer, VideoLayer, ShapeLayer, ButtonLayer, HotspotLayer, ProductCardLayer, GalleryLayer, EffectLayer, GroupLayer]),
) as never;

// ─────────────────────────────────────────────────────────────────────────────
// Flow layout (pages)
//
// A scene with layout "flow" is a page section: a tree of boxes (container, stack,
// grid) and blocks laid out by the browser (flexbox/grid), instead of absolutely
// positioned layers. Units are CSS px. Styles are per artboard: `style` is the base
// (first artboard); `overrides[artboardId]` apply when the container is at most that
// artboard's maxContainerWidth, cascading from wide to narrow.
//
// Design tokens are referenced as CSS custom properties `var(--vx-<group>-<key>)`,
// e.g. var(--vx-color-primary), var(--vx-space-md), var(--vx-font-heading).
// ─────────────────────────────────────────────────────────────────────────────

// Not all digits: PHP's json_decode would turn {"0":…,"1":…} into a list.
const tokenKey = z.string().regex(/^(?![0-9]+$)[a-z0-9][a-z0-9-]{0,30}$/, "token keys use lowercase letters, digits and - (not only digits)");
const tokenVar = (group: string) => z.string().regex(new RegExp(`^var\\(--vx-${group}-[a-z0-9][a-z0-9-]{0,30}\\)$`), `a ${group} token var(--vx-${group}-…)`);
/** A length in CSS px, or a spacing token. */
const Length = z.union([z.number().min(-4000).max(8000), tokenVar("space")]);
const FontSize = z.union([z.number().min(4).max(400), tokenVar("text")]);
const Radius = z.union([z.number().min(0).max(2000), tokenVar("radius")]);
const FontFamily = z.union([tokenVar("font"), z.string().max(120).regex(/^[A-Za-z0-9 ,'"-]+$/, "font family names")]);

export const Tokens = z.object({
  color: z.record(tokenKey, color).optional(),
  font: z.record(tokenKey, z.string().max(120).regex(/^[A-Za-z0-9 ,'"-]+$/)).optional(),
  /** Type scale (px). */
  text: z.record(tokenKey, z.number().min(4).max(400)).optional(),
  /** Spacing scale (px). */
  space: z.record(tokenKey, z.number().min(0).max(1000)).optional(),
  radius: z.record(tokenKey, z.number().min(0).max(2000)).optional(),
  shadow: z.record(tokenKey, Shadow).optional(),
});

export const NodeStyle = z
  .object({
    // Box
    width: z.union([z.number().min(1).max(8000), z.enum(["auto", "fill", "fit"])]),
    maxWidth: Length,
    minHeight: z.union([z.number().min(0).max(8000), z.literal("screen")]),
    aspectRatio: z.number().min(0.1).max(10),
    paddingTop: Length,
    paddingRight: Length,
    paddingBottom: Length,
    paddingLeft: Length,
    marginTop: Length,
    marginBottom: Length,
    // Layout of children (stack, grid, container, section)
    direction: z.enum(["row", "column"]),
    gap: Length,
    columns: z.number().int().min(1).max(12),
    align: z.enum(["start", "center", "end", "stretch"]),
    justify: z.enum(["start", "center", "end", "between", "around"]),
    wrap: z.boolean(),
    /** Grid item: columns spanned. */
    span: z.number().int().min(1).max(12),
    // Visual
    background: Fill,
    color,
    radius: Radius,
    border: z.object({ width: z.number().min(0).max(40), color, style: z.enum(["solid", "dashed", "dotted"]).default("solid") }),
    shadow: z.union([Shadow, tokenVar("shadow")]),
    opacity: z.number().min(0).max(1),
    // Text
    fontFamily: FontFamily,
    fontSize: FontSize,
    fontWeight: z.number().int().min(100).max(900),
    lineHeight: z.number().min(0.5).max(4),
    letterSpacing: z.number().min(-0.5).max(2),
    textAlign: z.enum(["left", "center", "right", "justify"]),
    transform: z.enum(["none", "uppercase", "lowercase", "capitalize"]),
    italic: z.boolean(),
    /** Visibility on this artboard (use in overrides to hide on a breakpoint). */
    hidden: z.boolean(),
  })
  .partial();

/** Entrance motion for a flow node, played once when it scrolls into view. */
export const FlowMotion = z.object({
  preset: PresetName,
  duration: z.number().min(100).max(5000).default(700),
  delay: z.number().min(0).max(5000).default(0),
  easing: Easing.default("easeOutCubic"),
  intensity: z.number().min(0).max(5).default(1),
});

/** Live data binding: the field is resolved on render (Woo product, site, page), falling back to the stored content. */
export const Binding = z.object({
  source: z.enum(["product", "site", "page"]),
  /** Product id; omitted = the page's product (page context). */
  ref: z.number().int().positive().optional(),
  field: z.enum(["title", "price", "regularPrice", "salePrice", "image", "gallery", "url", "addToCartUrl", "shortDescription", "description", "sku", "rating", "name", "tagline", "logo", "excerpt"]),
});

const Paragraphs = z.array(z.object({ runs: z.array(TextRun).min(1).max(200) })).min(1).max(100);

const FlowBase = {
  id,
  name: shortText.optional(),
  style: NodeStyle.optional(),
  overrides: z.record(id, NodeStyle).optional(),
  motion: FlowMotion.optional(),
  link: z.object({ href: url, newTab: z.boolean().optional() }).optional(),
  a11y: z.object({ label: z.string().max(300).optional(), decorative: z.boolean().optional() }).optional(),
  /** HTML id for in-page links (#anchor). */
  anchor: z.string().regex(/^[a-z][a-z0-9-]{0,60}$/).optional(),
};

export const FlowTextBlock = z.object({
  ...FlowBase,
  type: z.literal("text"),
  tag: z.enum(["h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "blockquote"]).default("p"),
  paragraphs: Paragraphs,
  bind: Binding.optional(),
});
export const FlowImageBlock = z.object({
  ...FlowBase,
  type: z.literal("image"),
  /** Optional when the image is bound (product image); the binding wins when it resolves. */
  assetId: id.optional(),
  alt: z.string().max(500).optional(),
  fit: z.enum(["cover", "contain"]).default("cover"),
  focalX: z.number().min(0).max(1).default(0.5),
  focalY: z.number().min(0).max(1).default(0.5),
  filter: ImageFilter.optional(),
  bind: Binding.optional(),
});
export const FlowVideoBlock = z.object({
  ...FlowBase,
  type: z.literal("video"),
  assetId: id,
  posterAssetId: id.optional(),
  autoplay: z.boolean().default(false),
  muted: z.boolean().default(true),
  loop: z.boolean().default(false),
  controls: z.boolean().default(true),
});
export const FlowButtonBlock = z.object({
  ...FlowBase,
  type: z.literal("button"),
  label: z.string().min(1).max(120),
  href: url,
  newTab: z.boolean().optional(),
  variant: z.enum(["solid", "outline", "ghost", "link"]).default("solid"),
  bind: Binding.optional(),
});
export const FlowProductCardBlock = z.object({
  ...FlowBase,
  type: z.literal("product-card"),
  product: ProductRef,
  show: z.object({ image: z.boolean().default(true), title: z.boolean().default(true), price: z.boolean().default(true), button: z.boolean().default(true) }).default({ image: true, title: true, price: true, button: true }),
  buttonLabel: z.string().max(60).default("Shop now"),
});
export const FlowGalleryBlock = z.object({
  ...FlowBase,
  type: z.literal("gallery"),
  assetIds: z.array(id).min(1).max(60),
  layout: z.enum(["grid", "masonry", "strip"]).default("grid"),
  columns: z.number().int().min(1).max(8).default(3),
});
export const FlowDividerBlock = z.object({ ...FlowBase, type: z.literal("divider") });
export const FlowSpacerBlock = z.object({ ...FlowBase, type: z.literal("spacer"), height: Length.default(48) });
/** Another VASTCR project (slider, lookbook…) rendered inline, exactly like its shortcode. */
export const FlowEmbedBlock = z.object({ ...FlowBase, type: z.literal("embed"), projectId: z.number().int().positive(), title: shortText.optional() });
export const FlowFormBlock = z.object({
  ...FlowBase,
  type: z.literal("form"),
  fields: z
    .array(
      z.object({
        id,
        kind: z.enum(["email", "text", "tel", "textarea", "checkbox"]),
        label: z.string().min(1).max(200),
        placeholder: z.string().max(200).optional(),
        required: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(12),
  submitLabel: z.string().min(1).max(60).default("Subscribe"),
  successMessage: z.string().max(300).default("Thanks! You're on the list."),
});
export const FlowAccordionBlock = z.object({
  ...FlowBase,
  type: z.literal("accordion"),
  items: z.array(z.object({ id, title: z.string().min(1).max(300), body: Paragraphs })).min(1).max(50),
  allowMultiple: z.boolean().default(false),
  /** Emit FAQPage structured data. */
  faqSchema: z.boolean().default(false),
});
export const FlowCountdownBlock = z.object({
  ...FlowBase,
  type: z.literal("countdown"),
  /** ISO 8601 date-time with offset, e.g. 2026-12-24T18:00:00+02:00. */
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/),
  expiredText: z.string().max(200).optional(),
  show: z.object({ days: z.boolean().default(true), hours: z.boolean().default(true), minutes: z.boolean().default(true), seconds: z.boolean().default(true) }).optional(),
});
export const FlowPricingBlock = z.object({
  ...FlowBase,
  type: z.literal("pricing"),
  tiers: z
    .array(
      z.object({
        id,
        name: z.string().min(1).max(100),
        price: z.string().max(40),
        period: z.string().max(40).optional(),
        description: z.string().max(300).optional(),
        features: z.array(z.string().max(200)).max(20).default([]),
        cta: z.object({ label: z.string().min(1).max(60), href: url }).optional(),
        highlight: z.boolean().optional(),
        product: ProductRef.optional(),
      }),
    )
    .min(1)
    .max(4),
});
export const FlowTestimonialBlock = z.object({
  ...FlowBase,
  type: z.literal("testimonial"),
  quote: Paragraphs,
  author: z.string().max(120),
  role: z.string().max(120).optional(),
  avatarAssetId: id.optional(),
  rating: z.number().min(0).max(5).optional(),
});
export const FlowIconListBlock = z.object({
  ...FlowBase,
  type: z.literal("icon-list"),
  icon: z.string().regex(/^[a-z0-9-]{1,40}$/).default("check"),
  items: z.array(z.object({ id, text: z.string().min(1).max(300), icon: z.string().regex(/^[a-z0-9-]{1,40}$/).optional() })).min(1).max(30),
});
export const FlowAddToCartBlock = z.object({
  ...FlowBase,
  type: z.literal("add-to-cart"),
  product: ProductRef,
  label: z.string().min(1).max(60).default("Add to cart"),
  quantity: z.boolean().default(false),
  showPrice: z.boolean().default(true),
});

const FlowBlocks = [
  FlowTextBlock,
  FlowImageBlock,
  FlowVideoBlock,
  FlowButtonBlock,
  FlowProductCardBlock,
  FlowGalleryBlock,
  FlowDividerBlock,
  FlowSpacerBlock,
  FlowEmbedBlock,
  FlowFormBlock,
  FlowAccordionBlock,
  FlowCountdownBlock,
  FlowPricingBlock,
  FlowTestimonialBlock,
  FlowIconListBlock,
  FlowAddToCartBlock,
] as const;

type FlowBlockT = z.infer<(typeof FlowBlocks)[number]>;
type FlowBoxT = Omit<z.infer<z.ZodObject<typeof FlowBase>>, never> & {
  /** container: centred, max-width wrapper; stack: flex row/column; grid: CSS grid. */
  type: "container" | "stack" | "grid";
  children: FlowNodeT[];
};
type FlowNodeT = FlowBlockT | FlowBoxT;

export const FLOW_BOX_TYPES = ["container", "stack", "grid"] as const;

export const FlowBox: z.ZodType<FlowBoxT> = z.lazy(() =>
  z.object({ ...FlowBase, type: z.enum(FLOW_BOX_TYPES), children: z.array(FlowNode).max(100) }),
) as never;

export const FlowNode: z.ZodType<FlowNodeT> = z.lazy(() => z.union([...FlowBlocks, FlowBox])) as never;

/** The flow content of a section (a scene with layout "flow"). */
export const FlowSection = z.object({
  /** Landmark element of the section. */
  tag: z.enum(["section", "header", "footer", "main", "aside", "nav"]).default("section"),
  anchor: z.string().regex(/^[a-z][a-z0-9-]{0,60}$/).optional(),
  style: NodeStyle.optional(),
  overrides: z.record(id, NodeStyle).optional(),
  children: z.array(FlowNode).max(100),
});

export const Transition = z.object({
  type: z.enum(["none", "fade", "slide", "zoom", "wipe", "blur"]),
  duration: z.number().min(0).max(10_000).default(700),
  direction: z.enum(["left", "right", "up", "down"]).optional(),
  easing: Easing.default("easeInOutCubic"),
});

export const Scene = z.object({
  id,
  name: shortText,
  duration: z.number().min(500).max(600_000).default(6000),
  background: Fill.default({ type: "solid", color: "#ffffff" }),
  /** Per-artboard scene height (scroll/landing sections can be taller than the artboard). */
  heights: z.record(id, z.number().int().min(100).max(20_000)).optional(),
  /** When animations start on the website: when the scene enters the viewport, or tied to scroll progress. */
  trigger: z.enum(["enter", "scroll"]).default("enter"),
  transition: Transition.optional(),
  layers: z.array(Layer).max(300),
  /** Accessible name of the section (landmark). */
  label: z.string().max(200).optional(),
  /**
   * canvas (default): absolutely positioned, animated layers. flow: a page section laid
   * out by the browser (see FlowSection); its `layers` stay empty.
   */
  layout: z.enum(["canvas", "flow"]).optional(),
  flow: FlowSection.optional(),
});

export const Asset = z.object({
  id,
  kind: z.enum(["image", "video", "audio", "svg", "font"]),
  src: z.string().max(2000),
  /** WordPress attachment ID on the site that owns the project. Not portable between sites. */
  wpId: z.number().int().positive().optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  mime: z.string().max(100).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  duration: z.number().min(0).optional(),
  alt: z.string().max(500).optional(),
  /** Template placeholders, e.g. "{{product.image}}", resolved on import. */
  placeholder: z.string().max(100).optional(),
});

export const AudioTrack = z.object({
  id,
  name: shortText,
  kind: z.enum(["music", "voice", "sfx"]),
  assetId: id,
  /** Position on the project timeline (ms). */
  start: z.number().min(0).max(3_600_000).default(0),
  /** Trim from the beginning of the source (ms). */
  offset: z.number().min(0).max(3_600_000).default(0),
  /** Played length (ms). Omitted = until source or project end. */
  duration: z.number().min(0).max(3_600_000).optional(),
  volume: z.number().min(0).max(1).default(0.8),
  fadeIn: z.number().min(0).max(60_000).default(0),
  fadeOut: z.number().min(0).max(60_000).default(0),
  loop: z.boolean().default(false),
  muted: z.boolean().optional(),
  /** Scene-specific audio: plays only while this scene is active. */
  sceneId: id.optional(),
  volumeKeyframes: z.array(z.object({ t: z.number().min(0), value: z.number().min(0).max(1) })).max(200).optional(),
});

export const Brand = z.object({
  colors: z.object({
    primary: color,
    secondary: color.optional(),
    accent: color.optional(),
    background: color.optional(),
    surface: color.optional(),
    text: color.optional(),
    muted: color.optional(),
  }),
  fonts: z.object({ heading: z.string().max(120), body: z.string().max(120) }),
  logoAssetId: id.optional(),
  radius: z.number().min(0).max(64).optional(),
  tone: z.string().max(300).optional(),
});

export const ExportPrefs = z.object({
  formats: z.array(z.enum(["vertical", "youtube", "feed", "square", "custom"])).min(1).max(5).optional(),
  fit: z.enum(["fit", "fill"]).optional(),
  quality: z.union([z.literal(720), z.literal(1080), z.literal(1440)]).optional(),
  fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).optional(),
  /** Background music mixed into exported videos (on top of the project's own audio tracks). */
  music: z
    .object({
      source: z.enum(["media", "cloud"]),
      /** Media library track: an audio asset of the project. */
      assetId: id.optional(),
      /** VASTCR Cloud library track. */
      trackId: z.string().max(100).optional(),
      url: z.string().url().max(2000).optional(),
      title: z.string().max(200).optional(),
      volume: z.number().min(0).max(1).default(0.8),
      /** Fade in/out (s). */
      fade: z.number().min(0).max(10).default(1.5),
      /** Lower the project's own audio under the music. */
      duck: z.boolean().default(true),
    })
    .optional(),
});

export const Settings = z.object({
  presentation: Presentation,
  autoplay: z.boolean().default(true),
  loop: z.boolean().default(true),
  /** Slider: show arrows/dots. */
  controls: z.boolean().default(true),
  /** Slider navigation style (shown when `controls` is on). */
  nav: z
    .object({
      arrows: z.enum(["round", "square", "minimal", "none"]).default("round"),
      arrowsAt: z.enum(["bottom", "sides"]).default("bottom"),
      dots: z.enum(["dots", "lines", "numbers", "progress", "none"]).default("dots"),
      theme: z.enum(["light", "dark"]).default("light"),
    })
    .optional(),
  /** Website embed max width in px (0 = full width). */
  maxWidth: z.number().int().min(0).max(8000).default(0),
  /** Background behind the stage on the website. */
  pageBackground: color.optional(),
  reducedMotion: z.enum(["respect", "static"]).default("respect"),
  /** Last video export choices in Studio (platform formats, background music). Not used by the website. */
  export: ExportPrefs.optional(),
});


export const Document = z.object({
  schema: z.literal(DOC_SCHEMA),
  id,
  type: ProjectType,
  meta: z.object({ title: z.string().min(1).max(200), description: z.string().max(1000).optional(), locale: z.string().max(20).optional() }),
  brand: Brand.optional(),
  /** Design tokens (flow sections reference them as var(--vx-<group>-<key>)). */
  tokens: Tokens.optional(),
  artboards: z.array(Artboard).min(1).max(8),
  scenes: z.array(Scene).min(1).max(100),
  /**
   * Global layers (logo, menu, a persistent call to action) shown above every canvas scene,
   * like a scene of their own with id "global". Their motion runs on project time: it plays
   * once and holds while slides change. Website: drawn once over the slides.
   */
  globals: Scene.optional(),
  assets: z.record(id, Asset),
  audio: z.object({ tracks: z.array(AudioTrack).max(16) }).default({ tracks: [] }),
  settings: Settings,
  /** Fonts used by the project (families) — loaded by the player/exporter. */
  fonts: z.array(z.object({ family: z.string().max(120), source: z.enum(["system", "google", "local"]).default("system"), weights: z.array(z.number().int()).max(9).optional() })).max(10).default([]),
});

export type VDocument = z.infer<typeof Document>;
export type VScene = z.infer<typeof Scene>;
export type VLayer = LayerT;
export type VLayerType = VLayer["type"];
export type VArtboard = z.infer<typeof Artboard>;
export type VAsset = z.infer<typeof Asset>;
export type VAnimation = z.infer<typeof Animation>;
export type VTrack = z.infer<typeof Track>;
export type VKeyframe = z.infer<typeof Keyframe>;
export type VAnimProperty = z.infer<typeof AnimProperty>;
export type VEasing = z.infer<typeof Easing>;
export type VPreset = z.infer<typeof PresetName>;
export type VFill = z.infer<typeof Fill>;
export type VFrame = z.infer<typeof Frame>;
export type VTextStyle = z.infer<typeof TextStyle>;
export type VAudioTrack = z.infer<typeof AudioTrack>;
export type VBrand = z.infer<typeof Brand>;
export type VTransition = z.infer<typeof Transition>;
export type VProjectType = z.infer<typeof ProjectType>;
export type VExportPrefs = z.infer<typeof ExportPrefs>;
export type VPresentation = z.infer<typeof Presentation>;
export type VProductRef = z.infer<typeof ProductRef>;
export type VTokens = z.infer<typeof Tokens>;
export type VNodeStyle = z.infer<typeof NodeStyle>;
export type VFlowSection = z.infer<typeof FlowSection>;
export type VFlowNode = FlowNodeT;
export type VFlowBox = FlowBoxT;
export type VFlowBlock = FlowBlockT;
export type VFlowNodeType = VFlowNode["type"];
export type VBinding = z.infer<typeof Binding>;
export type VFlowMotion = z.infer<typeof FlowMotion>;
