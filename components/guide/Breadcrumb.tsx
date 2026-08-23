import { Fragment } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type BreadcrumbItem = {
  label: string;
  /** 省略時はリンクなし（現在地）として太字表示する */
  href?: string;
};

export function Breadcrumb({
  items,
  className = "-mb-10",
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="パンくずリスト" className={`flex items-center gap-2 text-xs text-graphite ${className}`}>
      {items.map((item, i) => (
        <Fragment key={item.label}>
          {i > 0 && <ChevronRight className="w-4 h-4" aria-hidden="true" />}
          {item.href ? (
            <Link href={item.href} className="hover:text-ink transition-colors">
              {item.label}
            </Link>
          ) : (
            <span className="text-ink font-bold" aria-current="page">{item.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
