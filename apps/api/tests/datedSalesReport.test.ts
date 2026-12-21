import {beforeEach,describe,it,expect} from "vitest";
import {sql} from "drizzle-orm";
import {createTestDb} from "./testDb";
import {BadRequestError} from "../src/services/errors";
import {salesActivityReport} from "../src/services/datedReports";
let db:ReturnType<typeof createTestDb>;
const query={period:"Custom",dateFrom:"2026-10-25",dateTo:"2026-10-25"};
function order(id:string,status:string,quantity=1,amount=10,currency="EUR",at="2026-10-25T12:00:00Z") {
 db.run(sql`INSERT INTO products(id,sku,title,slug,type,status,category_id,stock_quantity) VALUES (${id},${id},'Current changed title',${id},'lot_item','draft','cat',0)`);
 db.run(sql`INSERT INTO orders(id,order_number,guest_email,status,payment_status,subtotal_amount,total_amount,currency,billing_address,shipping_address,created_at) VALUES (${id},${"ORDER-"+id},'unused@test.invalid',${status},'Paid',${amount},${amount},${currency},'{}','{}',${at})`);
 db.run(sql`INSERT INTO order_items(id,order_id,product_id,product_sku,product_title,product_slug,product_type,quantity,unit_price,total_price,currency) VALUES (${id+"-line"},${id},${id},${"SKU-"+id},${"Historical title "+id},${id},'lot_item',${quantity},${amount/quantity},${amount},${currency})`);
}
beforeEach(()=>{delete process.env.DATABASE_DRIVER;db=createTestDb();db.run(sql`INSERT INTO categories(id,name,slug) VALUES('cat','Test','cat')`);db.run(sql`INSERT INTO marketplace_connections(id,channel,account_label,status) VALUES('c','eBay','Synthetic','active')`);});
describe("Sales independently",()=>{
 it("keeps statuses and currencies separate, uses historical order lines and avoids channel join duplication",async()=>{
  order("eur","Completed",1,30);order("usd","paid",1,21,"USD");order("cancel","Cancelled",1,50,"USD");order("pending","Pending",1,9);order("refund","Refunded",1,20,"GBP");order("reversed","Completed",1,8);
  db.run(sql`INSERT INTO marketplace_orders(id,channel,external_order_id,marketplace_connection_id,internal_order_id,status,currency,subtotal,total,raw_payload_snapshot,ordered_at,imported_at) VALUES('mo1','eBay','ext1','c','usd','paid','USD',21,21,'{}','2026-10-25','2026-10-25')`);
  db.run(sql`INSERT INTO marketplace_orders(id,channel,external_order_id,marketplace_connection_id,internal_order_id,status,currency,subtotal,total,raw_payload_snapshot,ordered_at,imported_at) VALUES('mo2','eBay','ext2','c','usd','paid','USD',21,21,'{}','2026-10-25','2026-10-26')`);
  db.run(sql`INSERT INTO sale_reversals(id,order_id,reversal_type,financials_reversed,source_snapshot,idempotency_key) VALUES('rev','reversed','Full',1,'{}','rev-key')`);
  const r=await salesActivityReport(db,query);expect(r.rows).toHaveLength(6);expect(r.distinctSkuCount).toBe(2);
  expect(r.rows.find(x=>x.id==="sale:usd-line")).toMatchObject({channel:"eBay",currency:"USD",title:"Historical title usd",bucket:"Sales"});
  expect(r.totals).toEqual(expect.arrayContaining([{bucket:"Sales",currency:"EUR",units:1,amount:30,partial:false},{bucket:"Sales",currency:"USD",units:1,amount:21,partial:false},{bucket:"Cancellations",currency:"USD",units:1,amount:50,partial:false},{bucket:"Pending / other orders",currency:"EUR",units:1,amount:9,partial:false},{bucket:"Refunded orders",currency:"GBP",units:1,amount:20,partial:false},{bucket:"Reversed sales",currency:"EUR",units:1,amount:8,partial:false}]));
 });
 it("reports completed return units separately at original line value and their actual completion date",async()=>{
  order("old","Completed",1,30,"EUR","2026-01-01T12:00Z");
  db.run(sql`INSERT INTO return_requests(id,order_id,status,reason,requested_resolution,requested_at,completed_at) VALUES('ret','old','Completed','Other','Refund','2026-10-24','2026-10-25T12:00Z')`);
  db.run(sql`INSERT INTO return_items(id,return_request_id,order_item_id,quantity_requested,quantity_completed,completed_at) VALUES('item','ret','old-line',1,1,'2026-10-25T12:00Z')`);
  const r=await salesActivityReport(db,query);expect(r.rows).toHaveLength(1);expect(r.rows[0]).toMatchObject({bucket:"Returns (original line value)",quantity:1,amount:30});expect(r.distinctSkuCount).toBe(0);expect(r.notes.join(" ")).toContain("not refund payout");
 });
 it("uses inclusive autumn DST boundaries, not current product data or date-truncated UTC",async()=>{
  order("before","completed",1,1,"EUR","2026-10-24T20:59:59.999Z");order("start","completed",1,1,"EUR","2026-10-24 21:00:00");order("last","completed",1,1,"EUR","2026-10-25T21:59:59.999Z");order("outside","completed",1,1,"EUR","2026-10-25T22:00:00Z");
  const r=await salesActivityReport(db,query);expect(r.rows.map(x=>x.orderReference)).toEqual(["ORDER-start","ORDER-last"]);expect(r.totals[0]).toMatchObject({units:2,amount:2});
 });
 it("supports an empty result and rejects invalid range inputs",async()=>{
  expect((await salesActivityReport(db,query)).rows).toEqual([]);await expect(salesActivityReport(db,{period:"Custom",dateFrom:"bad",dateTo:"bad"})).rejects.toBeInstanceOf(BadRequestError);
 });
});
