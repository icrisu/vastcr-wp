/**
 * A/B goal tracking for VASTCR pages in a running experiment. The server assigned the
 * variant (sticky first-party cookie); this only reports goal completions once per
 * visitor with navigator.sendBeacon. No personal data is sent.
 */

type Goal = { id: string; type: "click" | "form" | "scroll" | "add_to_cart" | "purchase"; nodeId?: string; depth?: number };

export function trackExperiment(root: HTMLElement) {
  const exp = root.dataset.vxExp;
  const variant = root.dataset.vxVar;
  const url = root.dataset.vxBeacon;
  if (!exp || !variant || !url) return;
  let goals: Goal[] = [];
  try {
    goals = JSON.parse(root.dataset.vxGoals ?? "[]") as Goal[];
  } catch {
    return;
  }
  const sent = (g: Goal) => {
    try {
      return localStorage.getItem(`vx_ab_${exp}_${g.id}`) === "1";
    } catch {
      return false;
    }
  };
  const send = (g: Goal) => {
    if (sent(g)) return;
    try {
      localStorage.setItem(`vx_ab_${exp}_${g.id}`, "1");
    } catch {
      /* private mode: may count twice */
    }
    const body = JSON.stringify({ e: exp, v: variant, g: g.id });
    if (!navigator.sendBeacon?.(url, body)) void fetch(url, { method: "POST", body, keepalive: true, credentials: "same-origin" });
  };
  const inNode = (target: EventTarget | null, nodeId?: string) => {
    const el = target instanceof Element ? target : null;
    if (!el || !root.contains(el)) return false;
    return nodeId ? !!el.closest(`[data-node="${CSS.escape(nodeId)}"]`) : true;
  };

  for (const g of goals) {
    if (g.type === "click") {
      root.addEventListener("click", (e) => {
        const t = e.target instanceof Element ? e.target.closest("a, button") : null;
        if (t && inNode(t, g.nodeId)) send(g);
      }, { capture: true });
    } else if (g.type === "form") {
      root.addEventListener("vastcr:goal", (e) => {
        const d = (e as CustomEvent<{ goal: string; node?: string }>).detail;
        if (d?.goal === "form" && (!g.nodeId || d.node === g.nodeId)) send(g);
      });
    } else if (g.type === "add_to_cart") {
      root.addEventListener("submit", (e) => {
        if (e.target instanceof HTMLFormElement && e.target.classList.contains("vx-f-add-to-cart") && inNode(e.target, g.nodeId)) send(g);
      }, { capture: true });
    } else if (g.type === "scroll") {
      const depth = (g.depth ?? 75) / 100;
      const on = () => {
        const max = document.documentElement.scrollHeight - innerHeight;
        if (max <= 0 || scrollY / max >= depth) {
          send(g);
          removeEventListener("scroll", on);
        }
      };
      addEventListener("scroll", on, { passive: true });
    }
  }
}
