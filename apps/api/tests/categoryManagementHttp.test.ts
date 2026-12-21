import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { sql } from "drizzle-orm";
let db: any;
vi.mock("../src/db/client", async () => {
  const { createTestDb } = await import("./testDb"); db = createTestDb();
  return { db, dbRuntime: { driver: "sqlite", db, shutdown: async () => {} } };
});
let server: Server, base: string;
let owner: Record<string, string>, viewer: Record<string, string>;
const origin = "http://local-category-test.invalid";
beforeAll(async () => {
  delete process.env.DATABASE_DRIVER; process.env.ADMIN_APP_ORIGIN = origin;
  const router = (await import("../src/routes/categories")).default;
  const { createRequireAuth } = await import("../src/auth/permissions");
  const { requireAdminOriginForMutations } = await import("../src/auth/csrf");
  const { generateRawSessionToken, hashSessionToken } = await import("../src/services/adminAuth");
  const { adminUsers, adminSessions } = await import("../src/db/schema");
  for (const role of ["owner", "support_agent"]) {
    await db.insert(adminUsers).values({ id: role, email: `${role}@test.invalid`, passwordHash: "unused-fixture-hash", role, status: "active", sessionVersion: 1 });
    const raw = generateRawSessionToken(), now = new Date().toISOString();
    await db.insert(adminSessions).values({ id: role, tokenHash: hashSessionToken(raw), adminUserId: role, sessionVersion: 1, createdAt: now, lastSeenAt: now, expiresAt: new Date(Date.now() + 3600000).toISOString() });
    const headers = { Cookie: `noctella_admin_session=${raw}`, Origin: origin, "Content-Type": "application/json" };
    if (role === "owner") owner = headers; else viewer = headers;
  }
  const app = express(); app.use(express.json(), requireAdminOriginForMutations, createRequireAuth(db)); app.use("/api/categories", router);
  server = app.listen(0, "127.0.0.1"); await new Promise<void>(resolve => server.once("listening", resolve)); base = `http://127.0.0.1:${(server.address() as any).port}/api/categories`;
}, 30000);
afterAll(async () => { if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); delete process.env.ADMIN_APP_ORIGIN; });
async function create(name: string, parentId?: string, isActive = true) {
  const response = await fetch(base, { method: "POST", headers: owner, body: JSON.stringify({ name, parentId, isActive }) });
  expect(response.status).toBe(201); return response.json();
}

describe("authenticated category HTTP workflows", () => {
  it("keeps authentication, products.edit permission and mutation-origin enforcement", async () => {
    expect((await fetch(base + "/missing", { method: "DELETE" })).status).toBe(401);
    expect((await fetch(base + "/missing", { method: "DELETE", headers: viewer })).status).toBe(403);
    expect((await fetch(base + "/missing", { method: "DELETE", headers: { ...owner, Origin: "http://untrusted.invalid" } })).status).toBe(403);
  });
  it("creates Cameras & Optics -> Digital Cameras and reparents/removes an existing parent", async () => {
    const cameras = await create("Cameras & Optics"), digital = await create("Digital Cameras", cameras.id), existing = await create("Existing");
    expect(digital.parentId).toBe(cameras.id);
    let response = await fetch(base + "/" + existing.id, { method: "PUT", headers: owner, body: JSON.stringify({ parentId: digital.id }) });
    expect(response.status).toBe(200); expect((await response.json()).parentId).toBe(digital.id);
    response = await fetch(base + "/" + existing.id, { method: "PUT", headers: owner, body: JSON.stringify({ parentId: null }) });
    expect(response.status).toBe(200); expect((await response.json()).parentId).toBeUndefined();
    response = await fetch(base + "/" + cameras.id, { method: "PUT", headers: owner, body: JSON.stringify({ parentId: digital.id }) });
    expect(response.status).toBe(400); expect((await response.json()).error).toMatch(/cycle/);
  });
  it("deletes an empty category with 204 and then returns 404", async () => {
    const empty = await create("Empty HTTP");
    expect((await fetch(base + "/" + empty.id, { method: "DELETE", headers: owner })).status).toBe(204);
    expect((await fetch(base + "/" + empty.id, { headers: owner })).status).toBe(404);
  });
  it("returns a readable 409 blocker for an archived child and preserves Archive/Restore", async () => {
    const parent = await create("Blocked parent"), child = await create("Archived child HTTP", parent.id, false);
    const response = await fetch(base + "/" + parent.id, { method: "DELETE", headers: owner });
    expect(response.status).toBe(409); expect((await response.json()).error).toMatch(/child categories.*archived/);
    for (const action of ["archive", "restore"]) {
      const changed = await fetch(base + "/" + parent.id + "/" + action, { method: "POST", headers: owner, body: "{}" });
      expect(changed.status).toBe(200); expect((await changed.json()).isActive).toBe(action === "restore");
    }
    expect((await (await fetch(base + "/" + child.id, { headers: owner })).json()).parentId).toBe(parent.id);
  });
  it("returns a readable 409 blocker for an archived product, without deleting either record", async () => {
    const category = await create("Product category HTTP");
    db.run(sql`INSERT INTO products(id,sku,title,slug,type,status,category_id,stock_quantity) VALUES('http-p','HTTP-P','Synthetic','http-p','unique_item','archived',${category.id},0)`);
    const response = await fetch(base + "/" + category.id, { method: "DELETE", headers: owner });
    expect(response.status).toBe(409); expect((await response.json()).error).toMatch(/linked products.*archived/);
    expect((await fetch(base + "/" + category.id, { headers: owner })).status).toBe(200);
    expect(db.all(sql`SELECT category_id FROM products WHERE id='http-p'`)).toEqual([{ category_id: category.id }]);
  });
});
