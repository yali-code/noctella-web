"use client";

import { categoryHierarchy } from "@noctella/shared";
import { CategoryLinks } from "@/components/CategoryLinks";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { PublicCategory } from "@/lib/types";

export default function CategoriesPage() {
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ items: PublicCategory[] }>("/api/public/categories")
      .then((res) => setCategories(res.items))
      .catch(() => setError("Something went wrong loading categories. Please try again."))
      .finally(() => setLoading(false));
  }, []);

  const roots = categoryHierarchy(categories, { publicOnly: true }).filter(entry => entry.depth === 0).map(entry => entry.category);

  return (
    <section style={{ padding: "48px 40px" }}>
      <h1>Categories</h1>
      <hr className="noctella-divider" style={{ margin: "16px 0 24px" }} />

      {loading && (
        <p role="status" style={{ color: "var(--noctella-aged-bronze)", padding: "40px 0", textAlign: "center" }}>
          Loading...
        </p>
      )}

      {error && (
        <p role="alert" style={{ color: "#c86a6a", padding: "40px 0", textAlign: "center" }}>
          {error}
        </p>
      )}

      {!loading && !error && roots.length === 0 && (
        <p style={{ color: "var(--noctella-aged-bronze)", padding: "40px 0", textAlign: "center" }}>
          No categories are available yet.
        </p>
      )}

      {!loading && !error && roots.length > 0 && (
        <CategoryLinks categories={roots} label="Top-level categories" />
      )}
    </section>
  );
}
