"use client";

import { categoryHierarchy } from "@noctella/shared";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { categoryParentOptions } from "@/lib/categoryParentOptions";
import type { Category, PaginatedResult } from "@/lib/types";

interface FormState {
  id?: string;
  name: string;
  slug: string;
  description: string;
  parentId: string;
  displayImageUrl: string;
  seoTitle: string;
  metaDescription: string;
  displayOrder: string;
  isActive: boolean;
}

const emptyForm: FormState = {
  name: "",
  slug: "",
  description: "",
  parentId: "",
  displayImageUrl: "",
  seoTitle: "",
  metaDescription: "",
  displayOrder: "0",
  isActive: true,
};

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const parents = categoryParentOptions(categories, form.id);
  const hierarchy = categoryHierarchy(categories);

  async function refresh() {
    setLoaded(false);
    const items: Category[] = [];
    let page = 1;
    while (true) {
      const res = await api.get<PaginatedResult<Category>>(
        `/api/categories?pageSize=100&includeInactive=true&page=${page}`,
      );
      items.push(...res.items);
      if (items.length >= res.total) break;
      if (!res.items.length) throw new Error("Category list changed while loading. Please reload.");
      page++;
    }
    setCategories(items);
    setLoaded(true);
  }

  useEffect(() => {
    refresh().catch((err) => setError(err.message));
  }, []);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function revealForm() {
    queueMicrotask(() => {
      formRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    });
  }

  function addSubcategory(parent: Category) {
    setError(null);
    setFieldErrors({});
    setForm({ ...emptyForm, parentId: parent.id });
    revealForm();
  }

  function edit(category: Category) {
    setError(null);
    setFieldErrors({});
    revealForm();
    setForm({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description ?? "",
      parentId: category.parentId ?? "",
      displayImageUrl: category.displayImageUrl ?? "",
      seoTitle: category.seoTitle ?? "",
      metaDescription: category.metaDescription ?? "",
      displayOrder: String(category.displayOrder),
      isActive: category.isActive,
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFieldErrors({});
    const payload = {
      name: form.name,
      slug: form.slug || undefined,
      description: form.description || undefined,
      parentId: form.parentId || null,
      displayImageUrl: form.displayImageUrl || undefined,
      seoTitle: form.seoTitle || undefined,
      metaDescription: form.metaDescription || undefined,
      displayOrder: Number(form.displayOrder) || 0,
      isActive: form.isActive,
    };
    try {
      if (form.id) {
        await api.put(`/api/categories/${form.id}`, payload);
      } else {
        await api.post("/api/categories", payload);
      }
      setForm(emptyForm);
      await refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.details) {
          const mapped: Record<string, string> = {};
          for (const d of err.details) mapped[d.path] = d.message;
          setFieldErrors(mapped);
        }
      } else {
        setError("Something went wrong.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(category: Category) {
    setSaving(true);
    setError(null);
    try {
      await api.post(`/api/categories/${category.id}/${category.isActive ? "archive" : "restore"}`, {});
      if (form.id === category.id) setForm(prev => ({ ...prev, isActive: !category.isActive }));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update category.");
    } finally { setSaving(false); }
  }

  async function remove(category: Category) {
    if (!window.confirm(`Permanently delete "${category.name}"? Only categories without linked products or children can be deleted. This cannot be undone.`)) return;
    setSaving(true);
    setError(null);
    try {
      await api.delete(`/api/categories/${category.id}`);
      if (form.id === category.id || form.parentId === category.id) setForm(emptyForm);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete category.");
    } finally { setSaving(false); }
  }

  return (
    <div>
      <h1>Categories</h1>
      {error && <p role="alert" style={{ color: "#c86a6a" }}>{error}</p>}
      <hr className="noctella-divider" style={{ margin: "16px 0 24px" }} />

      <div style={{ display: "flex", gap: 32 }}>
        <div className="noctella-panel" style={{ flex: 1, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--noctella-antique-gold)" }}>
                <th style={thStyle}>Name</th>
                <th style={thStyle}>Parent</th>
                <th style={thStyle}>Slug</th>
                <th style={thStyle}>Order</th>
                <th style={thStyle}>Active</th>
                <th style={thStyle}></th>
              </tr>
            </thead>
            <tbody>
              {hierarchy.map(({ category: c, depth, issue }) => (
                <tr key={c.id} data-category-depth={depth} style={{ borderBottom: "1px solid rgba(122,106,79,0.3)" }}>
                  <td style={{ ...tdStyle, paddingInlineStart: 12 + depth * 18 }}>
                    {c.name}
                    {issue && <small style={{ display: "block" }}>{issue === "unavailable-parent" ? "Unavailable parent - edit to repair" : "Invalid hierarchy - edit to repair"}</small>}
                  </td>
                  <td style={tdStyle}>{categories.find(parent => parent.id === c.parentId)?.name ?? (c.parentId ? "Unavailable parent" : "None (top-level)")}</td>
                  <td style={tdStyle}>{c.slug}</td>
                  <td style={tdStyle}>{c.displayOrder}</td>
                  <td style={tdStyle}>{c.isActive ? "Yes" : "No"}</td>
                  <td style={tdStyle}>
                    <button style={linkButtonStyle} disabled={saving} onClick={() => edit(c)}>
                      Edit
                    </button>
                    <button style={linkButtonStyle} disabled={saving} onClick={() => addSubcategory(c)}>
                      Add subcategory
                    </button>
                    <button style={linkButtonStyle} disabled={saving} onClick={() => remove(c)}>
                      Delete
                    </button>
                    <button style={linkButtonStyle} disabled={saving} onClick={() => toggleActive(c)}>
                      {c.isActive ? "Archive" : "Restore"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="noctella-panel"
          style={{ width: 340, padding: 20, display: "flex", flexDirection: "column", gap: 12 }}
        >
          <h3 style={{ margin: 0 }}>{form.id ? "Edit Category" : "New Category"}</h3>
          <Field label="Name" error={fieldErrors.name}>
            <input style={inputStyle} value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Slug (optional)">
            <input style={inputStyle} value={form.slug} onChange={(e) => set("slug", e.target.value)} />
          </Field>
          <Field label="Description">
            <textarea
              style={{ ...inputStyle, minHeight: 60 }}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </Field>
          <Field label="Parent Category" error={fieldErrors.parentId}>
            <select style={inputStyle} value={form.parentId} disabled={!loaded || saving} onChange={(e) => set("parentId", e.target.value)}>
              <option value="">None (top-level)</option>
              {parents.map(parent => <option key={parent.id} value={parent.id}>{parent.label}</option>)}
            </select>
          </Field>
          <Field label="Display Image URL">
            <input
              style={inputStyle}
              value={form.displayImageUrl}
              onChange={(e) => set("displayImageUrl", e.target.value)}
            />
          </Field>
          <Field label="SEO Title">
            <input style={inputStyle} value={form.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} />
          </Field>
          <Field label="Meta Description">
            <input
              style={inputStyle}
              value={form.metaDescription}
              onChange={(e) => set("metaDescription", e.target.value)}
            />
          </Field>
          <Field label="Display Order">
            <input
              style={inputStyle}
              value={form.displayOrder}
              onChange={(e) => set("displayOrder", e.target.value)}
            />
          </Field>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} />
            Active
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="submit"
              disabled={saving || !loaded}
              style={{
                padding: "10px 18px",
                background: "var(--noctella-antique-gold)",
                color: "var(--noctella-night-navy)",
                border: "none",
                borderRadius: 4,
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {saving ? "Saving..." : form.id ? "Save Changes" : "Create Category"}
            </button>
            {form.id && (
              <button type="button" style={linkButtonStyle} onClick={() => setForm(emptyForm)}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
      <span style={{ color: "var(--noctella-aged-bronze)" }}>{label}</span>
      {children}
      {error && <span style={{ color: "#c86a6a", fontSize: 12 }}>{error}</span>}
    </label>
  );
}

const inputStyle: React.CSSProperties = {
  background: "var(--noctella-night-navy)",
  border: "1px solid var(--noctella-aged-bronze)",
  color: "var(--noctella-ivory)",
  borderRadius: 4,
  padding: "8px 10px",
  fontSize: 13,
};

const thStyle: React.CSSProperties = {
  padding: "10px 12px",
  color: "var(--noctella-bright-star-gold)",
  fontWeight: 500,
};

const tdStyle: React.CSSProperties = {
  padding: "10px 12px",
};

const linkButtonStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "var(--noctella-bright-star-gold)",
  cursor: "pointer",
  fontSize: 13,
  marginRight: 12,
  padding: 0,
};
