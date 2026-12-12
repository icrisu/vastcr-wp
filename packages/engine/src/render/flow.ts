import { __ } from "../i18n";
import type { VBinding, VDocument, VFill, VFlowNode, VNodeStyle, VProductRef, VScene, VTokens } from "../schema/document";
import { breakpointOrder, isBox, tokenCss, walkNodes } from "../core/flow";

/**
 * Flow (page section) renderer: document → semantic HTML + scoped CSS strings.
 *
 * app/Services/FlowRenderer.php is a line-by-line port of this file; their output is
 * compared byte for byte by `npm run parity`. Rules that keep both in step:
 *  - every style goes into the scoped <style> (no inline styles except text runs);
 *  - values in CSS are schema-validated numbers, enums, colours and token vars only;
 *  - HTML escaping mirrors WordPress esc_html / esc_attr / esc_url.
 */

export type ProductView = {
  id: number;
  title: string;
  price: string | null;
  regularPrice: string | null;
  url: string | null;
  addToCartUrl: string | null;
  image: { src: string; alt: string; width?: number; height?: number } | null;
  shortDescription?: string;
  description?: string;
  sku?: string;
};

export type FlowRenderContext = {
  doc: VDocument;
  /** Root scope class (e.g. vx-p123). */
  scope: string;
  /** Live product lookup; null/undefined falls back to the stored snapshot. */
  product?: (productId: number) => ProductView | null;
  /** The page's own product (bindings without ref). */
  pageProductId?: number;
  site?: { name: string; tagline: string; url: string; logo?: string };
  page?: { title: string; excerpt: string; url: string };
  /** Markup of an embedded project (already safe HTML), or null. */
  embed?: (projectId: number) => string | null;
  /** Form endpoint (REST URL). */
  formAction?: string;
  /** Post id of the page (sent with forms and beacons). */
  pageId?: number;
  /** Form node id just submitted without JavaScript (?vx_sent=): render it as sent. */
  sentForm?: string;
};

// ───────────────────────── escaping (mirrors WordPress) ─────────────────────────

export function escHtml(s: string): string {
  return String(s)
    .replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#[0-9]+|#x[0-9a-fA-F]+);)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
export const escAttr = escHtml;

export function escUrl(url: string): string {
  let u = String(url ?? "").trim();
  if (!u) return "";
  u = u.replace(/ /g, "%20");
  u = u.replace(/[^a-z0-9\-~+_.?#=!&;,/:%@$|*'()[\]\x80-\uffff]/gi, "");
  if (!u) return "";
  if (!u.includes(":") && !["/", "#", "?"].includes(u[0]) && !/^[a-z0-9-]+?\.php/i.test(u)) u = "http://" + u;
  u = u.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]*|#[0-9]+|#x[0-9a-fA-F]+);)/g, "&#038;").replace(/&amp;/g, "&#038;");
  u = u.replace(/'/g, "&#039;");
  const proto = /^([a-z][a-z0-9+.-]*):/i.exec(u);
  if (proto && !["http", "https", "mailto", "tel"].includes(proto[1].toLowerCase())) return "";
  return u;
}

/** Number → CSS/HTML text, identical to PHP's float/int string conversion for our ranges. */
export function num(n: number): string {
  return String(Number(n));
}

function cssUrl(src: string): string {
  return `url("${String(src).replace(/["\\<>\n\r]/g, "")}")`;
}

// ───────────────────────── icons ─────────────────────────

/** 24×24 stroke icons (same strings in PHP). */
export const FLOW_ICONS: Record<string, string> = {
  check: "M20 6 9 17l-5-5",
  x: "M18 6 6 18M6 6l12 12",
  star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9Z",
  heart: "M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5a5.5 5.5 0 0 0-10 3.5c0 2.3 1.5 4 3 5.5l7 7Z",
  truck: "M14 18V6H2v12h2m10 0H9m5 0h1m4 0h3v-5l-3-4h-5m-7 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  shield: "M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10Z",
  leaf: "M11 20A7 7 0 0 1 4 13c0-5 4-9 16-9 0 12-4 16-9 16Zm0 0c0-5 3-8 6-10",
  gift: "M20 12v10H4V12M2 7h20v5H2zM12 22V7m0 0H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7Zm0 0h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7Z",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14v4l3 2",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  sparkle: "M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6",
  plus: "M12 5v14M5 12h14",
};

function icon(name: string): string {
  const d = FLOW_ICONS[name] ?? FLOW_ICONS.check;
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
}

// ───────────────────────── CSS ─────────────────────────

const NATURAL_DISPLAY: Record<string, string> = {
  container: "block",
  stack: "flex",
  grid: "grid",
  text: "block",
  image: "block",
  video: "block",
  button: "inline-flex",
  "product-card": "flex",
  gallery: "grid",
  divider: "block",
  spacer: "block",
  embed: "block",
  form: "flex",
  accordion: "block",
  countdown: "flex",
  pricing: "grid",
  testimonial: "flex",
  "icon-list": "flex",
  "add-to-cart": "flex",
  section: "block",
};

function len(v: number | string): string {
  return typeof v === "number" ? `${num(v)}px` : v;
}

function fontFamily(v: string): string {
  if (v.startsWith("var(")) return v;
  const first = v.split(",")[0].replace(/['"]/g, "").trim();
  return `'${first}', ui-sans-serif, system-ui, sans-serif`;
}

export function fillDecls(fill: VFill | undefined, assets: VDocument["assets"]): string[] {
  if (!fill) return [];
  switch (fill.type) {
    case "none":
      return ["background:none"];
    case "solid":
      return [`background:${fill.color}`];
    case "gradient": {
      const stops = fill.stops.map((s) => `${s.color} ${num(Math.round(s.at * 10000) / 100)}%`).join(", ");
      return [`background:${fill.kind === "radial" ? `radial-gradient(circle at center, ${stops})` : `linear-gradient(${num(fill.angle)}deg, ${stops})`}`];
    }
    case "image": {
      const src = assets[fill.assetId]?.src;
      if (!src) return [];
      const overlay = fill.overlay ? `linear-gradient(${fill.overlay}, ${fill.overlay}), ` : "";
      return [
        `background:${overlay}${cssUrl(src)} ${num(Math.round(fill.focalX * 10000) / 100)}% ${num(Math.round(fill.focalY * 10000) / 100)}% / ${fill.fit === "contain" ? "contain" : "cover"} no-repeat`,
      ];
    }
    case "video":
      return fill.overlay ? [`background:${fill.overlay}`] : [];
  }
  return [];
}

/** Declarations for one style object. `type` decides the display restored by hidden:false. */
export function styleDecls(style: VNodeStyle | undefined, type: string, assets: VDocument["assets"]): string[] {
  if (!style) return [];
  const d: string[] = [];
  const s = style;
  if (s.width !== undefined) {
    if (typeof s.width === "number") d.push(`width:min(${num(s.width)}px, 100%)`, "flex:none");
    else if (s.width === "fill") d.push("width:100%", "flex:1 1 0", "min-width:0");
    else if (s.width === "fit") d.push("width:fit-content", "flex:none");
    else d.push("width:auto");
  }
  if (s.maxWidth !== undefined) d.push(`max-width:${len(s.maxWidth)}`);
  if (s.minHeight !== undefined) d.push(`min-height:${s.minHeight === "screen" ? "var(--vx-screen, 100svh)" : `${num(s.minHeight)}px`}`);
  if (s.aspectRatio !== undefined) d.push(`aspect-ratio:${num(s.aspectRatio)}`);
  if (s.paddingTop !== undefined) d.push(`padding-top:${len(s.paddingTop)}`);
  if (s.paddingRight !== undefined) d.push(`padding-right:${len(s.paddingRight)}`);
  if (s.paddingBottom !== undefined) d.push(`padding-bottom:${len(s.paddingBottom)}`);
  if (s.paddingLeft !== undefined) d.push(`padding-left:${len(s.paddingLeft)}`);
  if (s.marginTop !== undefined) d.push(`margin-top:${len(s.marginTop)}`);
  if (s.marginBottom !== undefined) d.push(`margin-bottom:${len(s.marginBottom)}`);
  if (s.direction !== undefined) d.push(`flex-direction:${s.direction}`);
  if (s.gap !== undefined) d.push(`gap:${len(s.gap)}`);
  if (s.columns !== undefined) d.push(`grid-template-columns:repeat(${num(s.columns)}, minmax(0, 1fr))`);
  if (s.align !== undefined) d.push(`align-items:${s.align}`);
  if (s.justify !== undefined) d.push(`justify-content:${s.justify === "between" ? "space-between" : s.justify === "around" ? "space-around" : s.justify}`);
  if (s.wrap !== undefined) d.push(`flex-wrap:${s.wrap ? "wrap" : "nowrap"}`);
  if (s.span !== undefined) d.push(`grid-column:span ${num(s.span)}`);
  if (s.background !== undefined) d.push(...fillDecls(s.background, assets));
  if (s.color !== undefined) d.push(`color:${s.color}`);
  if (s.radius !== undefined) d.push(`border-radius:${len(s.radius)}`);
  if (s.border !== undefined) d.push(`border:${num(s.border.width)}px ${s.border.style ?? "solid"} ${s.border.color}`);
  if (s.shadow !== undefined) d.push(`box-shadow:${typeof s.shadow === "string" ? s.shadow : `${num(s.shadow.x)}px ${num(s.shadow.y)}px ${num(s.shadow.blur)}px ${num(s.shadow.spread ?? 0)}px ${s.shadow.color}`}`);
  if (s.opacity !== undefined) d.push(`opacity:${num(s.opacity)}`);
  if (s.fontFamily !== undefined) d.push(`font-family:${fontFamily(s.fontFamily)}`);
  if (s.fontSize !== undefined) d.push(`font-size:${typeof s.fontSize === "number" ? `${num(s.fontSize)}px` : s.fontSize}`);
  if (s.fontWeight !== undefined) d.push(`font-weight:${num(s.fontWeight)}`);
  if (s.lineHeight !== undefined) d.push(`line-height:${num(s.lineHeight)}`);
  if (s.letterSpacing !== undefined) d.push(`letter-spacing:${num(s.letterSpacing)}em`);
  if (s.textAlign !== undefined) d.push(`text-align:${s.textAlign}`);
  if (s.transform !== undefined) d.push(`text-transform:${s.transform}`);
  if (s.italic !== undefined) d.push(`font-style:${s.italic ? "italic" : "normal"}`);
  if (s.hidden !== undefined) d.push(`display:${s.hidden ? "none" : NATURAL_DISPLAY[type] ?? "block"}`);
  return d;
}

/** Declarations that come from block properties (not styles). */
function blockDecls(node: VFlowNode): { self: string[]; child?: [string, string[]] } {
  switch (node.type) {
    case "gallery":
      return { self: node.layout === "strip" ? [] : [`grid-template-columns:repeat(${num(node.columns)}, minmax(0, 1fr))`] };
    case "spacer":
      return { self: [`height:${len(node.height)}`] };
    case "image":
      return { self: [], child: ["img", [`object-fit:${node.fit === "contain" ? "contain" : "cover"}`, `object-position:${num(Math.round(node.focalX * 10000) / 100)}% ${num(Math.round(node.focalY * 10000) / 100)}%`]] };
    case "pricing":
      return { self: [`grid-template-columns:repeat(${num(node.tiers.length)}, minmax(0, 1fr))`] };
    default:
      return { self: [] };
  }
}

function rule(sel: string, decls: string[]): string {
  return decls.length ? `${sel}{${decls.join(";")}}` : "";
}

/** Tokens + every flow section's rules (base, then @container overrides from wide to narrow). */
export function flowCss(doc: VDocument, scope: string, scenes: VScene[] = doc.scenes): string {
  const s = `.${scope}`;
  let css = "";
  const tokens = tokenCssWithFonts(doc.tokens);
  if (tokens) css += `${s}{${tokens}}`;
  const flowScenes = scenes.filter((x) => x.layout === "flow" && x.flow);
  if (!flowScenes.length) return css;
  for (const scene of flowScenes) {
    const f = scene.flow!;
    css += rule(`${s} .vx-n-${scene.id}`, styleDecls(f.style, "section", doc.assets));
    for (const { node } of walkNodes(f.children)) {
      const b = blockDecls(node);
      css += rule(`${s} .vx-n-${node.id}`, [...b.self, ...styleDecls(node.style, node.type, doc.assets)]);
      if (b.child) css += rule(`${s} .vx-n-${node.id}>${b.child[0]}`, b.child[1]);
    }
  }
  for (const ab of breakpointOrder(doc.artboards).slice(1)) {
    let inner = "";
    for (const scene of flowScenes) {
      const f = scene.flow!;
      inner += rule(`${s} .vx-n-${scene.id}`, styleDecls(f.overrides?.[ab.id], "section", doc.assets));
      for (const { node } of walkNodes(f.children)) inner += rule(`${s} .vx-n-${node.id}`, styleDecls(node.overrides?.[ab.id], node.type, doc.assets));
    }
    if (inner) css += `@container vx (max-width:${num(ab.maxContainerWidth!)}px){${inner}}`;
  }
  return css;
}

/** Token declarations; font tokens get a system fallback stack. */
export function tokenCssWithFonts(tokens: VTokens | undefined): string {
  if (!tokens) return "";
  const withFonts: VTokens = { ...tokens };
  if (tokens.font) {
    withFonts.font = Object.fromEntries(Object.entries(tokens.font).map(([k, v]) => [k, fontFamily(v)]));
  }
  return tokenCss(withFonts);
}

// ───────────────────────── data ─────────────────────────

function productOf(ctx: FlowRenderContext, ref: VProductRef | undefined | null): ProductView | null {
  if (!ref) return null;
  const live = ctx.product?.(ref.productId) ?? null;
  if (live) return live;
  const s = ref.snapshot;
  if (!s) return null;
  const img = s.imageAssetId ? ctx.doc.assets[s.imageAssetId] : undefined;
  return {
    id: ref.productId,
    title: s.title,
    price: s.price ?? null,
    regularPrice: s.regularPrice ?? null,
    url: s.url ?? null,
    addToCartUrl: null,
    image: img ? { src: img.src, alt: img.alt ?? s.title, width: img.width, height: img.height } : null,
  };
}

/** Resolves a binding to a plain value, or null (keep the stored content). */
export function resolveBinding(ctx: FlowRenderContext, b: VBinding | undefined): string | null {
  if (!b) return null;
  if (b.source === "site") {
    const site = ctx.site;
    if (!site) return null;
    if (b.field === "name" || b.field === "title") return site.name;
    if (b.field === "tagline") return site.tagline;
    if (b.field === "url") return site.url;
    if (b.field === "logo") return site.logo ?? null;
    return null;
  }
  if (b.source === "page") {
    const page = ctx.page;
    if (!page) return null;
    if (b.field === "title") return page.title;
    if (b.field === "excerpt") return page.excerpt;
    if (b.field === "url") return page.url;
    return null;
  }
  const id = b.ref ?? ctx.pageProductId;
  if (!id) return null;
  const p = ctx.product?.(id) ?? null;
  if (!p) return null;
  switch (b.field) {
    case "title":
    case "name":
      return p.title;
    case "price":
    case "salePrice":
      return p.price;
    case "regularPrice":
      return p.regularPrice ?? p.price;
    case "image":
      return p.image?.src ?? null;
    case "url":
      return p.url;
    case "addToCartUrl":
      return p.addToCartUrl;
    case "shortDescription":
    case "excerpt":
      return p.shortDescription ?? null;
    case "description":
      return p.description ?? null;
    case "sku":
      return p.sku ?? null;
  }
  return null;
}

// ───────────────────────── markup ─────────────────────────

type Para = { runs: { text: string; bold?: boolean; italic?: boolean; underline?: boolean; color?: string; href?: string }[] };

function runsHtml(paragraphs: Para[]): string {
  let out = "";
  for (const p of paragraphs) {
    out += '<span class="vx-p">';
    for (const r of p.runs) {
      let rs = "";
      if (r.bold) rs += "font-weight:700;";
      if (r.italic) rs += "font-style:italic;";
      if (r.underline) rs += "text-decoration:underline;";
      if (r.color) rs += `color:${r.color};`;
      let t = escHtml(r.text);
      if (rs) t = `<span style="${escAttr(rs)}">${t}</span>`;
      out += r.href ? `<a href="${escUrl(r.href)}">${t}</a>` : t;
    }
    out += "</span>";
  }
  return out;
}

function attrs(node: { id: string; anchor?: string; a11y?: { label?: string; decorative?: boolean }; motion?: unknown }, cls: string): string {
  let a = ` class="vx-f vx-f-${cls} vx-n-${node.id}${node.motion ? " vx-f-in" : ""}" data-node="${node.id}"`;
  if (node.anchor) a += ` id="${node.anchor}"`;
  if (node.a11y?.label) a += ` aria-label="${escAttr(node.a11y.label)}"`;
  if (node.a11y?.decorative) a += ' aria-hidden="true"';
  return a;
}

function imgTag(src: string, alt: string, width?: number, height?: number, lazy = true): string {
  return `<img src="${escUrl(src)}" alt="${escAttr(alt)}"${width && height ? ` width="${num(width)}" height="${num(height)}"` : ""}${lazy ? ' loading="lazy" decoding="async"' : ""}>`;
}

function linkOpen(node: { link?: { href: string; newTab?: boolean } }): [string, string] {
  if (!node.link) return ["", ""];
  return [`<a class="vx-f-link" href="${escUrl(node.link.href)}"${node.link.newTab ? ' target="_blank" rel="noopener"' : ""}>`, "</a>"];
}

export function renderNode(node: VFlowNode, ctx: FlowRenderContext): string {
  const assets = ctx.doc.assets;
  if (isBox(node)) {
    let inner = "";
    for (const c of node.children) inner += renderNode(c, ctx);
    if (node.link) inner += `<a class="vx-f-cover" href="${escUrl(node.link.href)}"${node.link.newTab ? ' target="_blank" rel="noopener"' : ""}><span class="vx-sr">${escHtml(node.a11y?.label ?? node.name ?? "")}</span></a>`;
    return `<div${attrs(node, node.type)}>${inner}</div>`;
  }
  switch (node.type) {
    case "text": {
      const bound = resolveBinding(ctx, node.bind);
      const body = bound !== null ? `<span class="vx-p">${escHtml(bound)}</span>` : runsHtml(node.paragraphs);
      const [lo, lc] = linkOpen(node);
      return `<${node.tag}${attrs(node, "text")}>${lo}${body}${lc}</${node.tag}>`;
    }
    case "image": {
      const asset = node.assetId ? assets[node.assetId] : undefined;
      let src = asset?.src ?? "";
      let alt = node.a11y?.decorative ? "" : (node.alt || asset?.alt || "");
      let w = asset?.width;
      let h = asset?.height;
      if (node.bind) {
        const p = node.bind.source === "product" ? (ctx.product?.(node.bind.ref ?? ctx.pageProductId ?? 0) ?? null) : null;
        if (p?.image) {
          src = p.image.src;
          alt = node.alt || p.image.alt || p.title;
          w = p.image.width;
          h = p.image.height;
        } else {
          const v = resolveBinding(ctx, node.bind);
          if (v) src = v;
        }
      }
      if (!src) return "";
      const [lo, lc] = linkOpen(node);
      return `<div${attrs(node, "image")}>${lo}${imgTag(src, alt, w, h)}${lc}</div>`;
    }
    case "video": {
      const src = assets[node.assetId]?.src;
      if (!src) return "";
      const poster = node.posterAssetId ? assets[node.posterAssetId]?.src : undefined;
      return `<div${attrs(node, "video")}><video src="${escUrl(src)}"${node.muted ? " muted" : ""}${node.loop ? " loop" : ""}${node.autoplay ? " autoplay" : ""}${node.controls ? " controls" : ""} playsinline preload="metadata"${poster ? ` poster="${escUrl(poster)}"` : ""}></video></div>`;
    }
    case "button": {
      const bound = resolveBinding(ctx, node.bind);
      const href = bound ?? node.href;
      return `<a${attrs(node, "button")} href="${escUrl(href)}" data-variant="${node.variant}"${node.newTab ? ' target="_blank" rel="noopener"' : ""}>${escHtml(node.label)}</a>`;
    }
    case "product-card": {
      const p = productOf(ctx, node.product);
      let out = `<a${attrs(node, "card")} href="${escUrl(p?.url ?? "#")}">`;
      if (node.show.image) out += `<span class="vx-f-card__img">${p?.image ? imgTag(p.image.src, p.image.alt || p.title, p.image.width, p.image.height) : ""}</span>`;
      out += '<span class="vx-f-card__body">';
      if (node.show.title) out += `<span class="vx-f-card__title">${escHtml(p?.title ?? "")}</span>`;
      if (node.show.price && p?.price) out += `<span class="vx-f-card__price">${p.regularPrice ? `<del>${escHtml(p.regularPrice)}</del> ` : ""}${escHtml(p.price)}</span>`;
      if (node.show.button) out += `<span class="vx-f-card__cta">${escHtml(node.buttonLabel)}</span>`;
      return out + "</span></a>";
    }
    case "gallery": {
      let out = `<div${attrs(node, "gallery")} data-layout="${node.layout}">`;
      for (const id of node.assetIds) {
        const a = assets[id];
        if (a) out += imgTag(a.src, a.alt ?? "", a.width, a.height);
      }
      return out + "</div>";
    }
    case "divider":
      return `<hr${attrs(node, "divider")}>`;
    case "spacer":
      return `<div${attrs(node, "spacer")} aria-hidden="true"></div>`;
    case "embed": {
      const html = ctx.embed?.(node.projectId) ?? null;
      return `<div${attrs(node, "embed")} data-project="${num(node.projectId)}">${html ?? ""}</div>`;
    }
    case "form": {
      const sent = ctx.sentForm === node.id;
      let out = `<form${attrs(node, "form")} method="post" action="${escUrl(ctx.formAction ?? "#")}" data-vx-form="${node.id}"${sent ? ' data-state="sent"' : ""}>`;
      for (const f of node.fields) {
        const name = `f_${f.id}`;
        const req = f.required ? " required" : "";
        const ph = f.placeholder ? ` placeholder="${escAttr(f.placeholder)}"` : "";
        if (f.kind === "checkbox") {
          out += `<label class="vx-f-check"><input type="checkbox" name="${name}" value="1"${req}> <span>${escHtml(f.label)}</span></label>`;
        } else if (f.kind === "textarea") {
          out += `<label class="vx-f-field"><span>${escHtml(f.label)}</span><textarea name="${name}" rows="4"${req}${ph}></textarea></label>`;
        } else {
          out += `<label class="vx-f-field"><span>${escHtml(f.label)}</span><input type="${f.kind}" name="${name}"${f.kind === "email" ? ' autocomplete="email"' : ""}${req}${ph}></label>`;
        }
      }
      out += `<input type="hidden" name="vx_form" value="${node.id}">`;
      if (ctx.pageId) out += `<input type="hidden" name="vx_page" value="${num(ctx.pageId)}">`;
      out += '<input class="vx-hp" type="text" name="vx_hp" value="" tabindex="-1" autocomplete="off" aria-hidden="true">';
      out += `<button type="submit" class="vx-f-button" data-variant="solid">${escHtml(node.submitLabel)}</button>`;
      out += `<p class="vx-f-form__ok" role="status"${sent ? "" : " hidden"}>${escHtml(node.successMessage)}</p>`;
      return out + "</form>";
    }
    case "accordion": {
      let out = `<div${attrs(node, "accordion")}>`;
      for (const it of node.items) {
        out += `<details class="vx-f-acc"${node.allowMultiple ? "" : ` name="acc-${node.id}"`}><summary>${escHtml(it.title)}${icon("plus")}</summary><div class="vx-f-acc__body">${runsHtml(it.body)}</div></details>`;
      }
      return out + "</div>";
    }
    case "countdown": {
      const show = node.show ?? { days: true, hours: true, minutes: true, seconds: true };
      const units: [keyof typeof show, string, string][] = [
        ["days", "d", "Days"],
        ["hours", "h", "Hours"],
        ["minutes", "m", "Minutes"],
        ["seconds", "s", "Seconds"],
      ];
      let out = `<div${attrs(node, "countdown")} data-until="${escAttr(node.until)}"${node.expiredText ? ` data-expired="${escAttr(node.expiredText)}"` : ""} role="timer">`;
      for (const [k, u, label] of units) if (show[k]) out += `<span class="vx-f-cd"><b data-u="${u}">--</b><small>${label}</small></span>`;
      return out + `<time class="vx-sr" datetime="${escAttr(node.until)}">${escHtml(node.until)}</time></div>`;
    }
    case "pricing": {
      let out = `<div${attrs(node, "pricing")}>`;
      for (const t of node.tiers) {
        out += `<div class="vx-f-tier"${t.highlight ? ' data-highlight="true"' : ""}>`;
        out += `<p class="vx-f-tier__name">${escHtml(t.name)}</p>`;
        out += `<p class="vx-f-tier__price"><b>${escHtml(t.price)}</b>${t.period ? `<small>${escHtml(t.period)}</small>` : ""}</p>`;
        if (t.description) out += `<p class="vx-f-tier__desc">${escHtml(t.description)}</p>`;
        if (t.features.length) {
          out += "<ul>";
          for (const f of t.features) out += `<li>${icon("check")}<span>${escHtml(f)}</span></li>`;
          out += "</ul>";
        }
        if (t.cta) out += `<a class="vx-f-button" data-variant="${t.highlight ? "solid" : "outline"}" href="${escUrl(t.cta.href)}">${escHtml(t.cta.label)}</a>`;
        out += "</div>";
      }
      return out + "</div>";
    }
    case "testimonial": {
      let out = `<figure${attrs(node, "testimonial")}>`;
      if (node.rating !== undefined) {
        const full = Math.round(node.rating);
        out += `<span class="vx-f-stars" role="img" aria-label="${escAttr(`${num(node.rating)} / 5`)}">${"★".repeat(full)}${"☆".repeat(5 - full)}</span>`;
      }
      out += `<blockquote>${runsHtml(node.quote)}</blockquote><figcaption>`;
      const av = node.avatarAssetId ? assets[node.avatarAssetId] : undefined;
      if (av) out += imgTag(av.src, "", 48, 48);
      out += `<span><b>${escHtml(node.author)}</b>${node.role ? `<small>${escHtml(node.role)}</small>` : ""}</span></figcaption>`;
      return out + "</figure>";
    }
    case "icon-list": {
      let out = `<ul${attrs(node, "icon-list")}>`;
      for (const it of node.items) out += `<li>${icon(it.icon ?? node.icon)}<span>${escHtml(it.text)}</span></li>`;
      return out + "</ul>";
    }
    case "add-to-cart": {
      const p = productOf(ctx, node.product);
      let out = `<form${attrs(node, "add-to-cart")} method="post" action="${escUrl(p?.url ?? "#")}">`;
      if (node.showPrice && p?.price) out += `<span class="vx-f-atc__price">${p.regularPrice ? `<del>${escHtml(p.regularPrice)}</del> ` : ""}${escHtml(p.price)}</span>`;
      if (node.quantity) out += `<input class="vx-f-atc__qty" type="number" name="quantity" value="1" min="1" step="1" inputmode="numeric" aria-label="${escAttr(__("Quantity", "vastcr"))}">`;
      out += `<button type="submit" name="add-to-cart" value="${num(node.product.productId)}" class="vx-f-button" data-variant="solid" data-vx-goal="add_to_cart">${escHtml(node.label)}</button>`;
      return out + "</form>";
    }
  }
  return "";
}

/** One flow section. */
export function renderFlowSection(scene: VScene, ctx: FlowRenderContext): string {
  const f = scene.flow;
  if (!f) return "";
  const tag = f.tag ?? "section";
  const label = scene.label ?? scene.name;
  let out = `<${tag} class="vx-flow vx-n-${scene.id}" data-scene="${scene.id}" data-node="${scene.id}"${f.anchor ? ` id="${f.anchor}"` : ""}${tag === "section" ? ` aria-label="${escAttr(label)}"` : ""}>`;
  const bg = f.style?.background;
  if (bg?.type === "video") {
    const src = ctx.doc.assets[bg.assetId]?.src;
    const poster = bg.posterAssetId ? ctx.doc.assets[bg.posterAssetId]?.src : undefined;
    if (src) out += `<div class="vx-flow__bg" aria-hidden="true"><video src="${escUrl(src)}" muted loop playsinline autoplay preload="metadata"${poster ? ` poster="${escUrl(poster)}"` : ""}></video></div>`;
  }
  for (const n of f.children) out += renderNode(n, ctx);
  return out + `</${tag}>`;
}

/** Entrance motion of flow nodes, for the player payload. */
export function flowMotionPayload(scenes: VScene[]): { id: string; m: NonNullable<VFlowNode["motion"]> }[] {
  const out: { id: string; m: NonNullable<VFlowNode["motion"]> }[] = [];
  for (const scene of scenes) {
    if (scene.layout !== "flow" || !scene.flow) continue;
    for (const { node } of walkNodes(scene.flow.children)) if (node.motion) out.push({ id: node.id, m: node.motion });
  }
  return out;
}

/** Font families a document's flow content uses (literal names and font tokens). */
export function flowFonts(doc: VDocument): string[] {
  const set = new Set<string>();
  for (const v of Object.values(doc.tokens?.font ?? {})) set.add(v.split(",")[0].replace(/['"]/g, "").trim());
  for (const scene of doc.scenes) {
    if (!scene.flow) continue;
    for (const { node } of walkNodes(scene.flow.children)) {
      for (const st of [node.style, ...Object.values(node.overrides ?? {})]) {
        const f = st?.fontFamily;
        if (f && !f.startsWith("var(")) set.add(f.split(",")[0].replace(/['"]/g, "").trim());
      }
    }
  }
  return [...set];
}
