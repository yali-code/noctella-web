import { categoryHierarchy } from "@noctella/shared";
import Link from "next/link";
import type { PublicCategory } from "@/lib/types";

export function CategoryDiscovery({ categories }: { categories: PublicCategory[] }) {
  return (
    <nav className="sf-category-list" aria-label="Product categories">
      <Link href="/categories">All categories</Link>
      {categoryHierarchy(categories, { publicOnly: true }).filter(entry => entry.depth === 0).map(({ category }) => (
        <Link key={category.id} href={`/category/${category.slug}`}>{category.name}</Link>
      ))}
    </nav>
  );
}
