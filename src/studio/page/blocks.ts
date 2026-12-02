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
  { key: "heading", name: "Heading", group: "Basic", icon: Heading, make: () => text("h2", "A clear, confident headline") },
  { key: "text", name: "Text", group: "Basic", icon: Type, make: () => text("p", "Write a short paragraph that tells visitors what they get and why it matters.") },
  { key: "button", name: "Button", group: "Basic", icon: MousePointerClick, make: () => button("Shop now", "#") },
  { key: "icon-list", name: "Icon list", group: "Basic", icon: ListChecks, make: () => ({ id: newId("n"), type: "icon-list", icon: "check", items: [{ id: newId("i"), text: "Free shipping over 50" }, { id: newId("i"), text: "30-day returns" }, { id: newId("i"), text: "Made to last" }] }) },
  { key: "divider", name: "Divider", group: "Basic", icon: Minus, make: () => ({ id: newId("n"), type: "divider" }) },
  { key: "spacer", name: "Spacer", group: "Basic", icon: MoveVertical, make: () => ({ id: newId("n"), type: "spacer", height: space("xl") }) },

  { key: "container", name: "Container", group: "Layout", icon: Box, make: () => container([]), hint: "Centred, max-width wrapper" },
  { key: "stack", name: "Stack", group: "Layout", icon: Rows3, make: () => stack([]), hint: "Vertical flow" },
  { key: "row", name: "Row", group: "Layout", icon: AlignJustify, make: () => row([]), hint: "Side by side, wraps on small screens" },
  { key: "grid2", name: "2 columns", group: "Layout", icon: Columns3, make: () => grid([stack([]), stack([])], 2, { overrides: { mobile: { columns: 1 } } }) },
  { key: "grid3", name: "3 columns", group: "Layout", icon: Columns3, make: () => grid([stack([]), stack([]), stack([])], 3, { overrides: { tablet: { columns: 2 }, mobile: { columns: 1 } } }) },

  { key: "image", name: "Image", group: "Media", icon: ImageIcon, media: "image", make: ({ assets }) => (assets[0] ? flow.image(assets[0].id, assets[0].alt ?? "", { style: { radius: "var(--vx-radius-md)" } }) : null) },
  { key: "video", name: "Video", group: "Media", icon: Film, media: "video", make: ({ assets }) => (assets[0] ? { id: newId("n"), type: "video", assetId: assets[0].id, autoplay: false, muted: true, loop: false, controls: true } : null) },
  { key: "gallery", name: "Gallery", group: "Media", icon: GalleryHorizontalEnd, media: "gallery", make: ({ assets }) => (assets.length ? { id: newId("n"), type: "gallery", assetIds: assets.map((a) => a.id), layout: "grid", columns: 3 } : null) },

  {
    key: "form",
    name: "Email signup",
    group: "Conversion",
    icon: Mail,
    make: () => ({ id: newId("n"), type: "form", fields: [{ id: newId("f"), kind: "email", label: "Email", placeholder: "you@example.com", required: true }], submitLabel: "Subscribe", successMessage: "Thanks! You're on the list." }),
  },
  {
    key: "accordion",
    name: "FAQ",
    group: "Conversion",
    icon: LayoutList,
    make: () => ({
      id: newId("n"),
      type: "accordion",
      allowMultiple: false,
      faqSchema: true,
      items: [
        { id: newId("q"), title: "How long does shipping take?", body: [{ runs: [{ text: "Orders ship within 24 hours and arrive in 2–4 working days." }] }] },
        { id: newId("q"), title: "Can I return my order?", body: [{ runs: [{ text: "Yes — you have 30 days to return anything, free of charge." }] }] },
      ],
    }),
  },
  { key: "countdown", name: "Countdown", group: "Conversion", icon: CalendarClock, make: () => ({ id: newId("n"), type: "countdown", until: inAWeek(), expiredText: "The offer has ended" }) },
  {
    key: "pricing",
    name: "Pricing",
    group: "Conversion",
    icon: Tags,
    make: () => ({
      id: newId("n"),
      type: "pricing",
      tiers: [
        { id: newId("t"), name: "Starter", price: "19", period: "/month", features: ["Everything you need", "Email support"], cta: { label: "Choose Starter", href: "#" } },
        { id: newId("t"), name: "Pro", price: "49", period: "/month", description: "Most popular", features: ["Everything in Starter", "Priority support", "Advanced analytics"], highlight: true, cta: { label: "Choose Pro", href: "#" } },
      ],
    }),
  },
  { key: "testimonial", name: "Testimonial", group: "Conversion", icon: Quote, make: () => ({ id: newId("n"), type: "testimonial", quote: [{ runs: [{ text: "The quality is outstanding — I've already ordered twice." }] }], author: "Maria P.", role: "Verified buyer", rating: 5 }) },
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
      return `${n.tag.toUpperCase()} · ${t.slice(0, 32) || "Empty"}`;
    }
    case "button":
      return `Button · ${n.label}`;
    case "container":
      return "Container";
    case "stack":
      return n.style?.direction === "row" ? "Row" : "Stack";
    case "grid":
      return `Grid · ${n.style?.columns ?? 1} col`;
    default:
      return n.type.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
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
