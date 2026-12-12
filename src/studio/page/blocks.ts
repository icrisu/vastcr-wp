import { blockTypeLabel } from "../labels";
import { __, sprintf } from "@wordpress/i18n";
import type { VAsset, VDocument, VFlowBox, VFlowNode, VNodeStyle, VScene } from "@vastcr/engine/core";
import { findNode, isBox, newId, resolveNodeStyle, walkNodes } from "@vastcr/engine/core";
import { flow } from "@vastcr/engine/build";
import type { VOperation } from "@vastcr/engine/ops";
import {
  AlignJustify,
  Box,
  CalendarClock,
  Columns3,
  Film,
  GalleryHorizontalEnd,
  Heading,
  Image as ImageIcon,
  LayoutList,
  ListChecks,
  Mail,
  Minus,
  MousePointerClick,
  MoveVertical,
  PanelsTopLeft,
  Quote,
  Rows3,
  ShoppingBag,
  ShoppingCart,
  Tags,
  Type,
  Clapperboard,
  type LucideIcon,
} from "lucide-react";

export const GROUP_LABELS: Record<BlockDef["group"], string> = {
  Basic: __("Basic", "vastcr"),
  Layout: __("Layout", "vastcr"),
  Media: __("Media", "vastcr"),
  Conversion: __("Conversion", "vastcr"),
  Commerce: __("Commerce", "vastcr"),
};

/** Something the user can drag or click into the page. */
export type BlockDef = {
  key: string;
  name: string;
  group: "Basic" | "Layout" | "Media" | "Conversion" | "Commerce";
  icon: LucideIcon;
  /** Builds the node (media blocks receive picked assets). */
  make: (ctx: { assets: VAsset[] }) => VFlowNode | null;
  /** Needs a media pick first. */
  media?: "image" | "video" | "gallery";
  hint?: string;
};

const { text, button, container, stack, row, grid, space, color } = flow;

const inAWeek = () => {
  const d = new Date(Date.now() + 7 * 86400000);
  d.setSeconds(0, 0);
  const off = -d.getTimezoneOffset();
  const pad = (n: number) => String(Math.abs(n)).padStart(2, "0");
  const local = new Date(d.getTime() + off * 60000).toISOString().slice(0, 16);
  return `${local}:00${off >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
};

export const BLOCKS: BlockDef[] = [
  { key: "heading", name: __("Heading", "vastcr"), group: "Basic", icon: Heading, make: () => text("h2", __("A clear, confident headline", "vastcr")) },
  { key: "text", name: __("Text", "vastcr"), group: "Basic", icon: Type, make: () => text("p", __("Write a short paragraph that tells visitors what they get and why it matters.", "vastcr")) },
  { key: "button", name: __("Button", "vastcr"), group: "Basic", icon: MousePointerClick, make: () => button(__("Shop now", "vastcr"), "#") },
  { key: "icon-list", name: __("Icon list", "vastcr"), group: "Basic", icon: ListChecks, make: () => ({ id: newId("n"), type: "icon-list", icon: "check", items: [{ id: newId("i"), text: __("Free shipping over 50", "vastcr") }, { id: newId("i"), text: __("30-day returns", "vastcr") }, { id: newId("i"), text: __("Made to last", "vastcr") }] }) },
  { key: "divider", name: __("Divider", "vastcr"), group: "Basic", icon: Minus, make: () => ({ id: newId("n"), type: "divider" }) },
  { key: "spacer", name: __("Spacer", "vastcr"), group: "Basic", icon: MoveVertical, make: () => ({ id: newId("n"), type: "spacer", height: space("xl") }) },

  { key: "container", name: __("Container", "vastcr"), group: "Layout", icon: Box, make: () => container([]), hint: __("Centred, max-width wrapper", "vastcr") },
  { key: "stack", name: __("Stack", "vastcr"), group: "Layout", icon: Rows3, make: () => stack([]), hint: __("Vertical flow", "vastcr") },
  { key: "row", name: __("Row", "vastcr"), group: "Layout", icon: AlignJustify, make: () => row([]), hint: __("Side by side, wraps on small screens", "vastcr") },
  { key: "grid2", name: __("2 columns", "vastcr"), group: "Layout", icon: Columns3, make: () => grid([stack([]), stack([])], 2, { overrides: { mobile: { columns: 1 } } }) },
  { key: "grid3", name: __("3 columns", "vastcr"), group: "Layout", icon: Columns3, make: () => grid([stack([]), stack([]), stack([])], 3, { overrides: { tablet: { columns: 2 }, mobile: { columns: 1 } } }) },

  { key: "image", name: __("Image", "vastcr"), group: "Media", icon: ImageIcon, media: "image", make: ({ assets }) => (assets[0] ? flow.image(assets[0].id, assets[0].alt ?? "", { style: { radius: "var(--vx-radius-md)" } }) : null) },
  { key: "video", name: __("Video", "vastcr"), group: "Media", icon: Film, media: "video", make: ({ assets }) => (assets[0] ? { id: newId("n"), type: "video", assetId: assets[0].id, autoplay: false, muted: true, loop: false, controls: true } : null) },
  { key: "gallery", name: __("Gallery", "vastcr"), group: "Media", icon: GalleryHorizontalEnd, media: "gallery", make: ({ assets }) => (assets.length ? { id: newId("n"), type: "gallery", assetIds: assets.map((a) => a.id), layout: "grid", columns: 3 } : null) },

  {
    key: "form",
    name: __("Email signup", "vastcr"),
    group: "Conversion",
    icon: Mail,
    make: () => ({ id: newId("n"), type: "form", fields: [{ id: newId("f"), kind: "email", label: __("Email", "vastcr"), placeholder: "you@example.com", required: true }], submitLabel: __("Subscribe", "vastcr"), successMessage: __("Thanks! You're on the list.", "vastcr") }),
  },
  {
    key: "accordion",
    name: __("FAQ", "vastcr"),
    group: "Conversion",
    icon: LayoutList,
    make: () => ({
      id: newId("n"),
      type: "accordion",
      allowMultiple: false,
      faqSchema: true,
      items: [
        { id: newId("q"), title: __("How long does shipping take?", "vastcr"), body: [{ runs: [{ text: __("Orders ship within 24 hours and arrive in 2–4 working days.", "vastcr") }] }] },
        { id: newId("q"), title: __("Can I return my order?", "vastcr"), body: [{ runs: [{ text: __("Yes, you have 30 days to return anything, free of charge.", "vastcr") }] }] },
      ],
    }),
  },
  { key: "countdown", name: __("Countdown", "vastcr"), group: "Conversion", icon: CalendarClock, make: () => ({ id: newId("n"), type: "countdown", until: inAWeek(), expiredText: __("The offer has ended", "vastcr") }) },
  {
    key: "pricing",
    name: __("Pricing", "vastcr"),
    group: "Conversion",
    icon: Tags,
    make: () => ({
      id: newId("n"),
      type: "pricing",
      tiers: [
        { id: newId("t"), name: __("Starter", "vastcr"), price: "19", period: __("/month", "vastcr"), features: [__("Everything you need", "vastcr"), __("Email support", "vastcr")], cta: { label: __("Choose Starter", "vastcr"), href: "#" } },
        { id: newId("t"), name: __("Pro", "vastcr"), price: "49", period: __("/month", "vastcr"), description: __("Most popular", "vastcr"), features: [__("Everything in Starter", "vastcr"), __("Priority support", "vastcr"), __("Advanced analytics", "vastcr")], highlight: true, cta: { label: __("Choose Pro", "vastcr"), href: "#" } },
      ],
    }),
  },
  { key: "testimonial", name: __("Testimonial", "vastcr"), group: "Conversion", icon: Quote, make: () => ({ id: newId("n"), type: "testimonial", quote: [{ runs: [{ text: __("The quality is outstanding. I've already ordered twice.", "vastcr") }] }], author: "Maria P.", role: __("Verified buyer", "vastcr"), rating: 5 }) },
];

export const COMMERCE_BLOCKS = { productCard: ShoppingBag, addToCart: ShoppingCart, embed: Clapperboard, section: PanelsTopLeft };

/** Payload carried by drag and drop inside the page editor. */
export type DragPayload =
  | { kind: "block"; key: string }
  | { kind: "node"; nodeId: string }
  | { kind: "section"; presetId: string }
  | { kind: "product"; productId: number; as: "product-card" | "add-to-cart" }
  | { kind: "embed"; projectId: number; title: string }
  | { kind: "asset"; asset: VAsset };

export const DRAG_MIME = "application/x-vastcr";
let current: DragPayload | null = null;
/** dataTransfer is unreadable during dragover; keep the payload here. */
export function setDrag(p: DragPayload | null) {
  current = p;
}
export function getDrag(): DragPayload | null {
  return current;
}

/** Where to insert: a parent (box id or null = section root) in a flow scene. */
export type DropTarget = { sceneId: string; parentId: string | null; index: number };

export function flowScenes(doc: VDocument): VScene[] {
  return doc.scenes.filter((s) => s.layout === "flow" && s.flow);
}

/** Insert target right after the current selection (or at the end of the first section). */
export function insertionPoint(doc: VDocument, selectedId: string | null, fallbackSceneId: string | null): DropTarget | null {
  if (selectedId) {
    const hit = findNode(doc, selectedId);
    if (hit) {
      if (isBox(hit.node)) return { sceneId: hit.scene.id, parentId: hit.node.id, index: hit.node.children.length };
      return { sceneId: hit.scene.id, parentId: hit.parent?.id ?? null, index: hit.index + 1 };
    }
    const scene = doc.scenes.find((s) => s.id === selectedId && s.flow);
    if (scene?.flow) {
      // Into the section's first container when there is one (the usual structure).
      const first = scene.flow.children[0];
      if (first && first.type === "container") return { sceneId: scene.id, parentId: first.id, index: first.children.length };
      return { sceneId: scene.id, parentId: null, index: scene.flow.children.length };
    }
  }
  const scene = (fallbackSceneId && doc.scenes.find((s) => s.id === fallbackSceneId && s.flow)) || flowScenes(doc)[0];
  if (!scene?.flow) return null;
  const first = scene.flow.children[0];
  if (first && first.type === "container") return { sceneId: scene.id, parentId: first.id, index: first.children.length };
  return { sceneId: scene.id, parentId: null, index: scene.flow.children.length };
}

/** Ops inserting a node (and any assets it needs). */
export function insertOps(target: DropTarget, node: VFlowNode, assets: VAsset[] = []): VOperation[] {
  return [
    ...assets.map((asset) => ({ op: "addAsset", asset }) as VOperation),
    { op: "insertNode", sceneId: target.sceneId, parentId: target.parentId ?? undefined, index: target.index, node },
  ];
}

/** Human label of a node. */
export function nodeLabel(n: VFlowNode): string {
  if (n.name) return n.name;
  switch (n.type) {
    case "text": {
      const t = n.paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join(" ").trim();
      return `${n.tag.toUpperCase()} · ${t.slice(0, 32) || __("Empty", "vastcr")}`;
    }
    case "button":
      return sprintf(__("Button · %s", "vastcr"), n.label);
    case "container":
      return __("Container", "vastcr");
    case "stack":
      return n.style?.direction === "row" ? __("Row", "vastcr") : __("Stack", "vastcr");
    case "grid":
      return sprintf(__("Grid · %d col", "vastcr"), Number(n.style?.columns ?? 1));
    default:
      return blockTypeLabel(n.type);
  }
}

/** Effective style on an artboard and which keys come from that artboard's override. */
export function styleState(target: { style?: VNodeStyle; overrides?: Record<string, VNodeStyle> }, doc: VDocument, artboardId: string) {
  const base = doc.artboards[0].id;
  const effective = resolveNodeStyle(target, doc.artboards, artboardId);
  const own = artboardId === base ? {} : (target.overrides?.[artboardId] ?? {});
  return { effective, overridden: new Set(Object.keys(own)), isBase: artboardId === base };
}

/** Deep copy with fresh ids (paste). */
export function cloneWithIds(n: VFlowNode): VFlowNode {
  const c = JSON.parse(JSON.stringify(n)) as VFlowNode;
  (c as { id: string }).id = newId("n");
  if (isBox(c)) for (const { node } of walkNodes((c as VFlowBox).children)) (node as { id: string }).id = newId("n");
  return c;
}

export { color as tokenColor };
