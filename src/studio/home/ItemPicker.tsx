import { __, sprintf } from "@wordpress/i18n";
import { useEffect, useRef, useState } from "react";
import { Check, ImageOff, Search, X } from "lucide-react";

/** What a picker tile shows for an item. */
export type Tile = { title: string; sub?: string; src?: string | null };

/** Fewest characters that start a search (shorter shows the most recent items). */
const MIN_CHARS = 2;
const DEBOUNCE = 300;

/**
 * Search-as-you-type grid for large lists (WooCommerce products, post type entries).
 * Shows the most recent items first, searches on the server after a short pause, drops
 * answers that arrive after a newer search, and pages with "Load more" instead of counting.
 * The picked list lives with the caller, so it survives new searches.
 */
export function ItemPicker<T extends { id: number }>({
  fetchPage,
  tile,
  picked,
  onPick,
  multi,
  max,
  noun,
  title,
  hint,
  filters,
  resetKey,
  compact,
  head,
}: {
  fetchPage: (search: string, page: number, filter: string) => Promise<{ items: T[]; hasMore: boolean }>;
  tile: (item: T) => Tile;
  picked: T[];
  onPick: (list: T[]) => void;
  multi: boolean;
  max: number;
  /** Plural noun for placeholders and empty states ("products", "entries"). */
  noun: string;
  title: string;
  hint: string;
  /** Optional filter chips (product categories). */
  filters?: { value: string; label: string }[];
  /** Changing it starts over (another post type). */
  resetKey?: string;
  compact?: boolean;
  /** Extra controls under the heading (post type chips). */
  head?: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<T[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);

  // Debounce typing; short queries fall back to the recent items.
  useEffect(() => {
    const next = q.trim().length >= MIN_CHARS ? q.trim() : "";
    if (next === term) return;
    const t = setTimeout(() => setTerm(next), next ? DEBOUNCE : 0);
    return () => clearTimeout(t);
  }, [q, term]);

  const keyRef = useRef<string | null>(null);
  useEffect(() => {
    // A new search, filter or list starts again at page 1.
    const key = [term, filter, resetKey ?? ""].join("\u0000");
    if (key !== keyRef.current) {
      keyRef.current = key;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const mine = ++seq.current;
    setLoading(true);
    setFailed(false);
    fetchPage(term, page, filter)
      .then((r) => {
        if (mine !== seq.current) return;
        setItems((prev) => (page > 1 ? [...prev, ...r.items.filter((x) => !prev.some((p) => p.id === x.id))] : r.items));
        setHasMore(r.hasMore);
      })
      .catch(() => {
        if (mine !== seq.current) return;
        if (page === 1) setItems([]);
        setHasMore(false);
        setFailed(true);
      })
      .finally(() => mine === seq.current && setLoading(false));
    // fetchPage is recreated by the caller on every render; the inputs above are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term, page, filter, resetKey]);

  const toggle = (it: T) => {
    const on = picked.some((x) => x.id === it.id);
    onPick(multi ? (on ? picked.filter((x) => x.id !== it.id) : [...picked, it].slice(0, max)) : on ? [] : [it]);
  };
  const full = multi && picked.length >= max;
  const first = loading && page === 1;

  return (
    <section className="st-wsource">
      <header className="st-wsource__head">
        <div>
          <h2>{title}</h2>
          <p>{hint}</p>
        </div>
        <label className="st-wsource__search">
          <Search size={14} />
          <input placeholder={sprintf(__("Search %s", "vastcr"), noun)} value={q} onChange={(e) => setQ(e.target.value)} aria-label={sprintf(__("Search %s", "vastcr"), noun)} />
          {q && (
            <button type="button" className="st-wsource__clear" aria-label={__("Clear search", "vastcr")} onClick={() => setQ("")}>
              <X size={12} />
            </button>
          )}
        </label>
      </header>
      {head}
      {filters && filters.length > 1 && (
        <div className="st-wchips" role="group" aria-label={__("Filter", "vastcr")}>
          <button type="button" aria-pressed={!filter} onClick={() => setFilter("")}>
            {__("All", "vastcr")}
          </button>
          {filters.map((f) => (
            <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(filter === f.value ? "" : f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
      {picked.length > 0 && (
        <ol className="st-wtray" aria-label={sprintf(__("Picked %s", "vastcr"), noun)}>
          {picked.map((p, i) => {
            const t = tile(p);
            return (
              <li key={p.id}>
                {t.src ? <img src={t.src} alt="" /> : <span className="st-wtray__noimg"><ImageOff size={12} /></span>}
                {multi && <b>{i + 1}</b>}
                <span className="st-wtray__name">{t.title}</span>
                <button type="button" aria-label={sprintf(__("Remove %s", "vastcr"), t.title)} onClick={() => toggle(p)}>
                  <X size={12} />
                </button>
              </li>
            );
          })}
          {full && <li className="st-wtray__full">{sprintf(__("That's the most a design takes (%d).", "vastcr"), max)}</li>}
        </ol>
      )}
      <div className={`st-wproducts${compact ? " st-wproducts--compact" : ""}`} aria-busy={loading}>
        {first
          ? Array.from({ length: compact ? 6 : 12 }, (_, i) => <span key={i} className="st-wproduct st-wproduct--skel" aria-hidden="true" />)
          : items.map((it) => {
              const on = picked.some((x) => x.id === it.id);
              const t = tile(it);
              return (
                <button key={it.id} type="button" className="st-wproduct" aria-pressed={on} disabled={!on && full} onClick={() => toggle(it)}>
                  {t.src ? (
                    <img src={t.src} alt="" loading="lazy" />
                  ) : (
                    <span className="st-wproduct__noimg">
                      <ImageOff size={16} />
                      <small>{__("No image", "vastcr")}</small>
                    </span>
                  )}
                  <b title={t.title}>{t.title}</b>
                  {t.sub && <small>{t.sub}</small>}
                  {on && <i>{multi ? picked.findIndex((x) => x.id === it.id) + 1 : <Check size={12} />}</i>}
                </button>
              );
            })}
        {!loading && !items.length && <p className="st-hint">{failed ? sprintf(__("Could not load %s. Try again in a moment.", "vastcr"), noun) : term ? sprintf(__("No %1$s match “%2$s”.", "vastcr"), noun, term) : sprintf(__("No %s found.", "vastcr"), noun)}</p>}
      </div>
      {hasMore && !first && (
        <button type="button" className="st-btn st-wmore" disabled={loading} onClick={() => setPage(page + 1)}>
          {loading ? __("Loading…", "vastcr") : __("Load more", "vastcr")}
        </button>
      )}
    </section>
  );
}
