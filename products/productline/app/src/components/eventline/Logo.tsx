import "@/components/productline/project-bar.css";

/** eventline's mark, the line and its yellow event from the site's favicon, and its name (spec 099 FR-030). */
export function Logo({ name }: { name: [string, string] }) {
  return (
    <span className="flex items-center gap-2 text-foreground">
      <svg viewBox="3 5 27.5 20" className="h-6 w-8 shrink-0" aria-hidden="true" data-testid="productline-mark">
        <path d="M4 20h5l3-9 4 12 3-8h5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="26.6" cy="14" r="2.9" className="mark-dot" />
      </svg>
      <span className="font-mono text-lg font-semibold tracking-tight">
        {name[0]}
        <span className="text-muted-foreground">{name[1]}</span>
      </span>
    </span>
  );
}
