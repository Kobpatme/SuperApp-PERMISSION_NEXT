import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { copy } from "@/lib/copy";
export const metadata: Metadata = { title: copy.feedback.notFound };
export default function NotFound() { return <AuthShell className="core-utility-page" title={copy.feedback.notFound} description={copy.feedback.notFoundDescription}><Link className="button" href="/">{copy.feedback.home}</Link></AuthShell>; }
