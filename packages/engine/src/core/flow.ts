import type { VArtboard, VDocument, VFlowBox, VFlowNode, VNodeStyle, VScene, VTokens } from "../schema/document";

/**
 * Flow layout helpers (page sections). Dependency-free: shared by Studio, the TS
 * renderer and VASTCR Cloud. The PHP renderer mirrors resolveNodeStyle/tokenCss.
 */

export const BOX_TYPES = new Set<string>(["container", "stack", "grid"]);

export function isBox(node: VFlowNode): node is VFlowBox {
  return BOX_TYPES.has(node.type);
}

export function isFlowScene(scene: Pick<VScene, "layout">): boolean {
  return scene.layout === "flow";
}

export type NodeHit = {
  scene: VScene;
  node: VFlowNode;
  /** The array holding the node (section children or a box's children). */
  siblings: VFlowNode[];
  index: number;
  /** Parent box, or null when the node sits directly in the section. */
  parent: VFlowBox | null;
  depth: number;
};

/** Depth-first walk over a list of flow nodes. */
export function* walkNodes(nodes: VFlowNode[], parent: VFlowBox | null = null, depth = 1): Generator<Omit<NodeHit, "scene">> {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    yield { node, siblings: nodes, index: i, parent, depth };
    if (isBox(node)) yield* walkNodes(node.children, node, depth + 1);
  }
}

/** Every flow node of every flow section. */
export function* walkDocNodes(doc: Pick<VDocument, "scenes">): Generator<NodeHit> {
  for (const scene of doc.scenes) {
    if (!scene.flow) continue;
    for (const hit of walkNodes(scene.flow.children)) yield { scene, ...hit };
  }
}

export function findNode(doc: Pick<VDocument, "scenes">, nodeId: string): NodeHit | null {
  for (const hit of walkDocNodes(doc)) if (hit.node.id === nodeId) return hit;
  return null;
}

/** Ids of a node and all its descendants. */
export function nodeIds(node: VFlowNode): string[] {
  const out = [node.id];
  if (isBox(node)) for (const { node: n } of walkNodes(node.children)) out.push(n.id);
  return out;
}

/**
 * Artboards that act as breakpoints, widest first (the base artboard, then responsive
 * artboards by descending maxContainerWidth). Overrides cascade in this order.
 */
export function breakpointOrder(artboards: VArtboard[]): VArtboard[] {
  const [base, ...rest] = artboards;
  const responsive = rest.filter((a) => a.maxContainerWidth).sort((a, b) => (b.maxContainerWidth ?? 0) - (a.maxContainerWidth ?? 0));
  return base ? [base, ...responsive] : [];
}

/**
 * The effective style of a node (or section) on an artboard: the base style, then
 * every override from the widest breakpoint down to the requested one — the same
 * cascade the renderers produce with nested @container rules.
 */
export function resolveNodeStyle(target: { style?: VNodeStyle; overrides?: Record<string, VNodeStyle> }, artboards: VArtboard[], artboardId?: string): VNodeStyle {
  let out: VNodeStyle = { ...(target.style ?? {}) };
  if (!artboardId || !target.overrides) return out;
  const order = breakpointOrder(artboards);
  const at = order.findIndex((a) => a.id === artboardId);
  if (at < 0) return { ...out, ...(target.overrides[artboardId] ?? {}) };
  for (let i = 1; i <= at; i++) {
    const o = target.overrides[order[i].id];
    if (o) out = { ...out, ...o };
  }
  return out;
}

/** CSS custom property name of a token, e.g. ("color", "primary") → --vx-color-primary. */
export function tokenVarName(group: keyof VTokens, key: string): string {
  return `--vx-${group}-${key}`;
}

/** Reference to a token usable in any style value, e.g. var(--vx-space-md). */
export function tokenRef(group: keyof VTokens, key: string): string {
  return `var(${tokenVarName(group, key)})`;
}

/** Parses var(--vx-<group>-<key>) back into its parts, or null. */
export function parseTokenRef(value: unknown): { group: string; key: string } | null {
  if (typeof value !== "string") return null;
  const m = /^var\(--vx-([a-z]+)-([a-z0-9][a-z0-9-]*)\)$/.exec(value);
  return m ? { group: m[1], key: m[2] } : null;
}

/** Declarations (`--vx-color-primary:#111;…`) for the tokens, in a stable order. */
export function tokenCss(tokens: VTokens | undefined): string {
  if (!tokens) return "";
  const out: string[] = [];
  const groups: (keyof VTokens)[] = ["color", "font", "text", "space", "radius", "shadow"];
  for (const g of groups) {
    const rec = tokens[g] as Record<string, unknown> | undefined;
    if (!rec) continue;
    for (const key of Object.keys(rec).sort()) {
      const v = rec[key];
      let css: string;
      if (g === "shadow") {
        const s = v as { x: number; y: number; blur: number; spread?: number; color: string };
        css = `${s.x}px ${s.y}px ${s.blur}px ${s.spread ?? 0}px ${s.color}`;
      } else if (g === "font") css = String(v);
      else if (typeof v === "number") css = `${v}px`;
      else css = String(v);
      out.push(`${tokenVarName(g, key)}:${css}`);
    }
  }
  return out.join(";");
}

/** Resolves a style value that may be a token reference to its concrete value. */
export function resolveTokenValue<T>(value: T, tokens: VTokens | undefined): T | string | number {
  const ref = parseTokenRef(value);
  if (!ref || !tokens) return value;
  const rec = tokens[ref.group as keyof VTokens] as Record<string, unknown> | undefined;
  const v = rec?.[ref.key];
  return (typeof v === "string" || typeof v === "number" ? v : value) as T | string | number;
}
