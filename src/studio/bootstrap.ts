export type Bootstrap = {
  restUrl: string;
  nonce: string;
  adminUrl: string;
  siteUrl: string;
  siteName: string;
  version: string;
  woocommerce: boolean;
  user: { id: number; name: string; canPublish: boolean; canManage: boolean; canUpload: boolean };
  cloud: { connected: boolean; account?: string | null; connectedAt?: string | null; cloudUrl?: string };
  cloudUrl: string;
  assetsUrl: string;
  /** Language of the WordPress user, as a browser locale ("ro-RO"). */
  locale: string;
};

let cached: Bootstrap | null = null;

export function boot(): Bootstrap {
  if (cached) return cached;
  const el = document.getElementById("vastcr-bootstrap");
  cached = JSON.parse(el?.textContent ?? "{}") as Bootstrap;
  return cached;
}
