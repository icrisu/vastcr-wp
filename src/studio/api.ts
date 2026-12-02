import type { VDocument } from "@vastcr/engine/core";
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
    throw new ApiError(res.status, json?.code ?? "error", json?.message ?? `Request failed (${res.status})`, (json?.data as Record<string, unknown>) ?? undefined);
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

export const api = {
  request: <T,>(method: string, path: string, body?: unknown) => request<T>(method, path, body),
  listProjects: (q: { search?: string; type?: string } = {}) =>
    request<{ items: ProjectSummary[]; total: number }>("GET", `projects?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}`),
  createProject: (doc: VDocument) => request<ProjectFull>("POST", "projects", { doc }),
  getProject: (id: number) => request<ProjectFull>("GET", `projects/${id}`),
  saveProject: (id: number, doc: VDocument, revision: number) => request<{ id: number; revision: number }>("PUT", `projects/${id}`, { doc, revision }),
  publishProject: (id: number) => request<{ id: number; publishedRevision: number; shortcode: string }>("POST", `projects/${id}/publish`),
  unpublishProject: (id: number) => request<{ id: number }>("POST", `projects/${id}/unpublish`),
  trashProject: (id: number) => request<{ id: number }>("DELETE", `projects/${id}`),
  revisions: (id: number) => request<{ revision: number; source: string; created_at: string }[]>("GET", `projects/${id}/revisions`),
  revision: (id: number, rev: number) => request<{ doc: VDocument }>("GET", `projects/${id}/revisions/${rev}`),
  products: (q: { search?: string; category?: string; limit?: number }) =>
    request<{ available: boolean; items: Product[] }>("GET", `products?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]))}`),
  connection: () => request<Record<string, unknown>>("GET", "connection"),
  startConnection: () => request<{ authorizeUrl: string }>("POST", "connection/start"),
  disconnect: () => request<{ disconnected: boolean }>("POST", "connection/disconnect"),
};
