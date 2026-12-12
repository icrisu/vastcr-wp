import { createContext, useContext, useId } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import type { AddGroup, InspectorSection } from "../store";

type SectionId = InspectorSection | AddGroup;

const AccordionContext = createContext<{ open: SectionId | null; toggle: (id: SectionId) => void } | null>(null);

/** The sections inside open one at a time. */
export function Accordion<T extends SectionId>({ open, onChange, children }: { open: T | null; onChange: (id: T | null) => void; children: React.ReactNode }) {
  return <AccordionContext.Provider value={{ open, toggle: (id) => onChange(id === open ? null : (id as T)) }}>{children}</AccordionContext.Provider>;
}

/** Header button of an accordion item (a panel section, or a motion inside one). */
export function AccordionToggle({ open, bodyId, onToggle, children }: { open: boolean; bodyId: string; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      className="st-section__toggle"
      aria-expanded={open}
      aria-controls={open ? bodyId : undefined}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === " ") e.stopPropagation(); // Space toggles here, it must not play the timeline
      }}
    >
      <ChevronDown size={14} aria-hidden />
      {children}
    </button>
  );
}

/** A panel section. With an `id`, inside an accordion, its title opens and closes it. The icon shows there only. */
export function Section({ id, title, icon: Icon, children, action }: { id?: SectionId; title: string; icon?: LucideIcon; children: React.ReactNode; action?: React.ReactNode }) {
  const accordion = useContext(AccordionContext);
  const bodyId = useId();
  if (!id || !accordion) {
    return (
      <section className="st-section">
        <div className="st-section__head">
          <span className="st-section__title">{title}</span>
          {action}
        </div>
        {children}
      </section>
    );
  }
  const open = accordion.open === id;
  return (
    <section className="st-section st-section--acc" data-open={open}>
      <div className="st-section__head">
        <AccordionToggle open={open} bodyId={bodyId} onToggle={() => accordion.toggle(id)}>
          {Icon && <Icon size={15} aria-hidden />}
          <span className="st-section__title">{title}</span>
        </AccordionToggle>
        {action}
      </div>
      {open && (
        <div className="st-section__body" id={bodyId}>
          {children}
        </div>
      )}
    </section>
  );
}
