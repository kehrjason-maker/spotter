import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";

export default function LegalLayout({ children }: LayoutProps<"/legal">) {
  return (
    <main className="pt-safe mx-auto max-w-2xl px-5 pb-16">
      <div className="py-6">
        <Link href="/welcome">
          <Wordmark className="text-lg" />
        </Link>
      </div>
      <div className="rounded-xl bg-warning-soft px-4 py-3 text-sm">
        Entwurf: Dieser Text ist eine technische Vorlage und noch nicht rechtlich geprüft. Vor einer öffentlichen
        Veröffentlichung muss er von einer fachkundigen Person geprüft und ergänzt werden.
      </div>
      <article className="mt-6 space-y-4 text-[15px] leading-relaxed [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-muted [&_li]:text-muted">
        {children}
      </article>
    </main>
  );
}
