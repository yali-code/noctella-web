import Link from "next/link";
import type { PublicCategory } from "@/lib/types";

/** Same responsive cards for root browsing and a category's direct children. */
export function CategoryLinks({ categories, label }: { categories: PublicCategory[]; label: string }) {
  return (
    <nav aria-label={label} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 16 }}>
      {categories.map(category => (
        <Link key={category.id} href={`/category/${category.slug}`} className="noctella-panel"
          style={{ display: "block", padding: 20, textAlign: "center", textDecoration: "none", color: "var(--noctella-ivory)", fontSize: 14 }}>
          {category.name}
        </Link>
      ))}
    </nav>
  );
}
