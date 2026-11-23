import Link from "next/link";
import { TruncatedText } from "@/components/ui/truncated-text";

type BreadcrumbMode = "full" | "parent-only" | "hidden";

export function PageHeader({ title, description, eyebrow, parent, actions, className, rowClassName, breadcrumbMode = "full" }: {
 title: string; description?: string; eyebrow?: string; parent?: { label: string; href: string }; actions?: React.ReactNode; className?: string; rowClassName?: string; breadcrumbMode?: BreadcrumbMode;
}) {
  return (
    <header className={`page-heading ui-page-header border-b border-[var(--color-border)] pb-2 ${className ?? ""}`.trim()} data-ui="page-header">
      <div className={`page-heading-row flex flex-wrap items-start gap-2 ${rowClassName ?? "justify-between"}`}>
        <div className="page-heading-content min-w-0 flex-1">
          {parent && breadcrumbMode !== "hidden" && (
            <nav aria-label="เส้นทางนำทาง" className="page-heading-breadcrumb flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
              <Link className="underline-offset-4 hover:text-[var(--color-brand)] hover:underline" href={parent.href}>{parent.label}</Link>
              {breadcrumbMode === "full" && <>
                <span aria-hidden="true"> / </span>
                <span aria-current="page" className="font-semibold text-[var(--color-text)]">{title}</span>
              </>}
            </nav>
          )}
          {eyebrow && <p className="eyebrow text-sm font-bold text-[var(--color-brand)]">{eyebrow}</p>}
          <h1 className="my-0 text-xl font-extrabold leading-tight tracking-tight text-[var(--color-text)] sm:text-2xl"><TruncatedText text={title} lines={2}/></h1>
          {description && <TruncatedText className="text-sm leading-6 text-[var(--color-text-muted)]" text={description} lines={2}/>}
        </div>
        {actions && <div className="page-heading-actions ml-auto flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
