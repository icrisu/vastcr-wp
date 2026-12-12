import { __, sprintf } from "@wordpress/i18n";
import type { VBrand, VDocument } from "@vastcr/engine/core";
import { boot } from "./bootstrap";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const b = boot();
  const res = await fetch(b.restUrl + path.replace(/^\//, ""), {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-WP-Nonce": b.nonce },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as { data?: unknown; code?: string; message?: string } | null;
  if (!res.ok) {
    throw new ApiError(res.status, json?.code ?? "error", json?.message ?? sprintf(__("Request failed (%d)", "vastcr"), res.status), (json?.data as Record<string, unknown>) ?? undefined);
  }
  return (json?.data ?? json) as T;
}

export type ProjectSummary = {
  id: number;
  title: string;
  type: VDocument["type"];
  status: "draft" | "published";
  revision: number;
  publishedRevision: number | null;
  hasUnpublished: boolean;
  modified: string;
  author: string;
  editUrl: string;
  shortcode: string;
  scenes: number;
  preview?: VDocument | null;
  isPage?: boolean;
  url?: string | null;
  slug?: string | null;
};
export type ProjectFull = ProjectSummary & { doc: VDocument; publishedAt: string | null; canPublish: boolean };

export type Product = {
  id: number;
  sku: string;
  title: string;
  url: string;
  price: string;
  regularPrice: string | null;
  onSale: boolean;
  inStock: boolean;
  image: { wpId: number; src: string; width: number; height: number; alt: string } | null;
  categories: string[];
  shortDescription: string;
};

/** A post or custom post type entry (ContentCatalog::normalize). */
export type Entry = {
  id: number;
  type: string;
  title: string;
  url: string;
  excerpt: string;
  image: Product["image"];
  gallery: NonNullable<Product["image"]>[];
};
export type ContentType = { name: string; label: string; count: number };

const query = (q: Record<string, unknown>) => new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));

export type PageSettings = {
  layout: "canvas" | "theme";
  productId: number;
  seo: { title: string; description: string; image: string; noindex: boolean };
  slug: string;
  url: string;
  frontPage: boolean;
  base: string;
};
/** Showing a project on other websites (EmbedService::describe). */
export type EmbedSettings = { enabled: boolean; domains: string[]; url: string; snippet: string };
export type ExperimentGoal = { id: string; type: "click" | "form" | "scroll" | "add_to_cart" | "purchase"; label: string; nodeId?: string; depth?: number };
export type Experiment = {
  id: string;
  name: string;
  status: "draft" | "running" | "paused" | "completed";
  variants: { id: string; name: string; docId: number; weight: number }[];
  goals: ExperimentGoal[];
  primaryGoal: string;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  winner: string | null;
};
export type ExperimentStats = { totals: Record<string, Record<string, number>>; daily: { variant: string; day: string; metric: string; count: number }[] };

export const api = {
  request: <T,>(method: string, path: string, body?: unknown) => request<T>(method, path, body),
  listProjects: (q: { search?: string; type?: string } = {}) =>
    request<{ items: ProjectSummary[]; total: number }>("GET", `projects?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}`),
  createProject: (doc: VDocument) => request<ProjectFull>("POST", "projects", { doc }),
  getProject: (id: number) => request<ProjectFull>("GET", `projects/${id}`),
  saveProject: (id: number, doc: VDocument, revision: number) => request<{ id: number; revision: number }>("PUT", `projects/${id}`, { doc, revision }),
  publishProject: (id: number) => request<{ id: number; publishedRevision: number; shortcode: string }>("POST", `projects/${id}/publish`),
  unpublishProject: (id: number) => request<{ id: number }>("POST", `projects/${id}/unpublish`),
  embed: (id: number) => request<EmbedSettings>("GET", `projects/${id}/embed`),
  saveEmbed: (id: number, patch: { enabled?: boolean; domains?: string[] }) => request<EmbedSettings>("PUT", `projects/${id}/embed`, patch),
  trashProject: (id: number) => request<{ id: number }>("DELETE", `projects/${id}`),
  revisions: (id: number) => request<{ revision: number; source: string; created_at: string }[]>("GET", `projects/${id}/revisions`),
  revision: (id: number, rev: number) => request<{ doc: VDocument }>("GET", `projects/${id}/revisions/${rev}`),
  products: (q: { search?: string; category?: string; limit?: number; page?: number }) => request<{ available: boolean; items: Product[]; hasMore: boolean }>("GET", `products?${query(q)}`),
  productCategories: () => request<{ id: number; slug: string; name: string; count: number; parent: number }[]>("GET", "products/categories"),
  contentTypes: () => request<ContentType[]>("GET", "content/types"),
  contentEntries: (q: { type: string; search?: string; limit?: number; page?: number }) => request<{ items: Entry[]; hasMore: boolean }>("GET", `content/entries?${query(q)}`),
  pageSettings: (id: number) => request<PageSettings>("GET", `pages/${id}/settings`),
  savePageSettings: (id: number, patch: Partial<PageSettings>) => request<PageSettings>("PUT", `pages/${id}/settings`, patch),
  convertToPage: (id: number) => request<ProjectFull>("POST", `projects/${id}/convert-to-page`),
  previewLink: (id: number) => request<{ url: string; expires: string }>("POST", `projects/${id}/preview-link`),
  submissions: (id: number) => request<{ id: number; date: string; form: string; fields: Record<string, string> }[]>("GET", `pages/${id}/submissions`),
  experiment: (id: number) => request<{ experiment: Experiment | null; stats: ExperimentStats | null }>("GET", `pages/${id}/experiment`),
  createExperiment: (id: number, body: { name?: string; goals?: Partial<ExperimentGoal>[] }) => request<Experiment>("POST", `pages/${id}/experiment`, body),
  updateExperiment: (id: number, body: Record<string, unknown>) => request<Experiment>("PATCH", `pages/${id}/experiment`, body),
  addVariant: (id: number, from = "a") => request<Experiment>("POST", `pages/${id}/experiment/variants`, { from }),
  experimentAction: (id: number, action: "start" | "pause") => request<Experiment>("POST", `pages/${id}/experiment/${action}`),
  declareWinner: (id: number, variant: string) => request<Experiment>("POST", `pages/${id}/experiment/winner`, { variant }),
  deleteExperiment: (id: number) => request<{ deleted: boolean }>("DELETE", `pages/${id}/experiment`),
  brand: () => request<{ brand: VBrand | null; suggested: unknown }>("GET", "brand"),
  saveBrand: (brand: VBrand) => request<VBrand>("PUT", "brand", { brand }),
  connection: () => request<Record<string, unknown>>("GET", "connection"),
  startConnection: () => request<{ authorizeUrl: string }>("POST", "connection/start"),
  disconnect: () => request<{ disconnected: boolean }>("POST", "connection/disconnect"),
};
