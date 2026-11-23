import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import styles from "./ui-request.module.css";

export function RequestShell({ title, description, parent, actions, utility, children, content, className }: { title: string; description?: string; parent?: { label: string; href: string }; actions?: ReactNode; utility?: ReactNode; children?: ReactNode; content?: ReactNode; className?: string }) {
  return <div className={[styles.requestShell, className].filter(Boolean).join(" ")}>
    <PageHeader title={title} description={description} parent={parent} actions={actions} />
    {utility}
    <section className={styles.requestShellContent} aria-label="เนื้อหาคำขอพาดสาย">{content ?? children}</section>
  </div>;
}
