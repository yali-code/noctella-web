import {beforeAll,afterAll,describe,it,expect,vi} from "vitest";
import express from "express";
import type {Server} from "node:http";
import {sql} from "drizzle-orm";
let db:any;
vi.mock("../src/db/client",async()=>{const {createTestDb}=await import("./testDb");db=createTestDb();return{db,dbRuntime:{driver:"sqlite",db,shutdown:async()=>{}}};});
let server:Server,base:string;
beforeAll(async()=>{
 process.env.ERP_INTEGRATION_KEY="dated-report-test-only";delete process.env.DATABASE_DRIVER;
 const router=(await import("../src/routes/erp")).default;const app=express();app.use(express.json());app.use("/api/erp",router);server=app.listen(0,"127.0.0.1");await new Promise<void>(r=>server.once("listening",r));base=`http://127.0.0.1:${(server.address() as any).port}`;
 db.run(sql`INSERT INTO categories(id,name,slug) VALUES('cat','Test','cat')`);
 db.run(sql`INSERT INTO products(id,sku,title,slug,type,status,category_id,stock_quantity,purchase_cost,purchase_currency) VALUES('p','TEST-SKU','Test product','p','unique_item','draft','cat',3,4,'EUR')`);
 db.run(sql`INSERT INTO stock_movements(id,product_id,type,quantity_delta,stock_before,stock_after,created_at) VALUES('m','p','purchase_receipt',2,1,3,'2026-03-29T12:00Z')`);
 db.run(sql`INSERT INTO orders(id,order_number,guest_email,status,payment_status,subtotal_amount,total_amount,currency,billing_address,shipping_address,created_at) VALUES('o','ORDER-TEST','unused@test.invalid','Completed','Paid',10,10,'EUR','{}','{}','2026-03-29T12:00Z')`);
 db.run(sql`INSERT INTO order_items(id,order_id,product_id,product_sku,product_title,product_slug,product_type,quantity,unit_price,total_price,currency) VALUES('line','o','p','SALE-SKU','Original sale title','p','unique_item',1,10,10,'EUR')`);
},30000);
afterAll(async()=>{if(server)await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));delete process.env.ERP_INTEGRATION_KEY;});
const headers={"X-Noctella-ERP-Key":"dated-report-test-only","X-Noctella-ERP-Client-Version":"0.1.0"};
const dates="period=Custom&dateFrom=2026-03-29&dateTo=2026-03-29";
describe.each(["stock-receipts","sales-activity"])("%s authenticated HTTP",type=>{
 it("requires ERP authentication",async()=>{const r=await fetch(`${base}/api/erp/reports/${type}?${dates}`);expect(r.status).toBe(401);});
 it("returns correctly dated rows/totals and maps invalid dates to 400",async()=>{
  const r=await fetch(`${base}/api/erp/reports/${type}?${dates}`,{headers});expect(r.status).toBe(200);const data=await r.json();expect(data.rows).toHaveLength(1);expect(data.range).toMatchObject({startUtc:"2026-03-28T22:00:00.000Z",endExclusiveUtc:"2026-03-29T21:00:00.000Z"});expect(data.totals[0]).toMatchObject(type==="stock-receipts"?{units:2,amount:8}:{units:1,amount:10});
  expect((await fetch(`${base}/api/erp/reports/${type}?period=Custom&dateFrom=bad&dateTo=bad`,{headers})).status).toBe(400);
 });
});
it("preserves current-stock Inventory JSON/CSV and does not change stock while reading dated reports",async()=>{
 const json=await(await fetch(`${base}/api/erp/reports/inventory/export?format=json`,{headers})).json();expect(json.columns).toEqual(["id","sku","title","status","stockQuantity","priceEur"]);
 const csv=await(await fetch(`${base}/api/erp/reports/inventory/export?format=csv`,{headers})).text();expect(csv).toContain("unitPurchaseCostEur,stockValueEur,costStatus");expect(csv).toContain("Total on-hand units,3");expect(csv).toContain("Total recorded stock value EUR (complete),12.00");
 expect(db.all(sql`SELECT stock_quantity FROM products`)).toEqual([{stock_quantity:3}]);expect(db.all(sql`SELECT id FROM stock_movements`)).toHaveLength(1);
});

it("preserves the existing Sales JSON and CSV export contracts",async()=>{
 const response=await fetch(base+"/api/erp/reports/sales/export?format=json",{headers});expect(response.status).toBe(200);
 const json=await response.json();expect(json.columns).toEqual(["id","sku","title","status","stockQuantity","priceEur"]);expect(json.rows[0].sku).toBe("TEST-SKU");
 const csvResponse=await fetch(base+"/api/erp/reports/sales/export?format=csv",{headers});expect(csvResponse.status).toBe(200);
 const csv=await csvResponse.text();expect(csv.split("\n")[0]).toBe("id,sku,title,status,stockQuantity,priceEur");expect(csv).not.toContain("summaryMetric");
});
