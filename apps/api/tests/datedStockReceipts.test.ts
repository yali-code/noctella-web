import {beforeEach,describe,it,expect} from "vitest";
import {sql} from "drizzle-orm";
import {createTestDb} from "./testDb";
import {stockReceiptsReport} from "../src/services/datedReports";
let db:ReturnType<typeof createTestDb>;
const query={period:"Custom",dateFrom:"2026-03-29",dateTo:"2026-03-29"};
function product(id:string,cost:number|null,currency="EUR") {db.run(sql`INSERT INTO products(id,sku,title,slug,type,status,category_id,stock_quantity,purchase_cost,purchase_currency) VALUES (${id},${id},${"Часовник "+id},${id},'unique_item','draft','cat',0,${cost},${currency})`);}
function movement(id:string,p:string,qty:number,type="purchase_receipt",at="2026-03-29T12:00:00Z"){db.run(sql`INSERT INTO stock_movements(id,product_id,type,quantity_delta,stock_before,stock_after,created_at) VALUES (${id},${p},${type},${qty},0,${qty},${at})`);}
beforeEach(()=>{delete process.env.DATABASE_DRIVER;db=createTestDb();db.run(sql`INSERT INTO categories(id,name,slug) VALUES('cat','Test','cat')`);});
describe("Stock Receipts independently",()=>{
 it("reads positive dated movements, labels returns/adjustments/rollbacks and totals recorded costs",async()=>{
  product("known",12.345);product("missing",null);product("free",0);product("usd",5,"USD");
  movement("a","known",3,"purchase_receipt","2026-03-28 22:00:00");movement("b","known",1);movement("c","missing",2,"return_in");movement("d","free",1,"sale_rollback");movement("e","usd",1,"manual_adjustment");movement("negative","known",-1,"manual_adjustment");movement("sale","known",-1,"sale");
  const r=await stockReceiptsReport(db,query);
  expect(r.rows).toHaveLength(5);expect(r.distinctSkuCount).toBe(4);expect(r.totals).toEqual([{bucket:"Stock additions",currency:"EUR",units:8,amount:49.4,partial:true}]);
  expect(r.rows.find(x=>x.id==="a")).toMatchObject({unitCostEur:12.35,amount:37.05,date:"2026-03-28T22:00:00.000Z"});
  expect(r.rows.find(x=>x.id==="c")).toMatchObject({type:"Return received",amount:null});expect(r.rows.find(x=>x.id==="d")).toMatchObject({type:"Sale cancellation rollback",unitCostEur:0,amount:0});expect(r.rows.find(x=>x.id==="e")).toMatchObject({type:"Positive adjustment",amount:null});
  expect(db.all(sql`SELECT stock_quantity FROM products`)).toEqual(Array(4).fill({stock_quantity:0}));
 });
 it("includes start/end-day instants, excludes next midnight, and normalizes SQL UTC / ISO offsets",async()=>{
  product("p",1);movement("before","p",1,"purchase_receipt","2026-03-28T21:59:59.999Z");movement("start","p",1,"purchase_receipt","2026-03-28 22:00:00");movement("offset","p",1,"purchase_receipt","2026-03-29T04:00:00+03:00");movement("last","p",1,"purchase_receipt","2026-03-29T20:59:59.999Z");movement("outside","p",1,"purchase_receipt","2026-03-29T21:00:00Z");
  const r=await stockReceiptsReport(db,query);expect(r.rows.map(x=>x.id)).toEqual(["start","offset","last"]);expect(r.totals[0].units).toBe(3);
 });
 it("returns the full filtered result, not a 50/100-row page, and handles unknown/empty costs",async()=>{
  product("p",null);for(let n=0;n<105;n++)movement("r"+n,"p",1);
  const r=await stockReceiptsReport(db,query);expect(r.rows).toHaveLength(105);expect(r.distinctSkuCount).toBe(1);expect(r.totals[0]).toMatchObject({units:105,amount:null,partial:true});
  const empty=await stockReceiptsReport(db,{period:"Custom",dateFrom:"2020-01-01",dateTo:"2020-01-01"});expect(empty.rows).toEqual([]);expect(empty.distinctSkuCount).toBe(0);expect(empty.totals).toEqual([]);
 });
 it("treats a finite but unusable overflowing recorded cost as unknown",async()=>{
  product("overflow",Number.MAX_VALUE);movement("m","overflow",1);
  const result=await stockReceiptsReport(db,query);
  expect(result.rows[0]).toMatchObject({unitCostEur:null,amount:null});
  expect(result.totals[0]).toMatchObject({amount:null,partial:true});
 });
 it("does not modify ledger or current quantity when generating a report",async()=>{
  product("p",2);movement("m","p",1);const before=db.all(sql`SELECT * FROM stock_movements`);await stockReceiptsReport(db,query);expect(db.all(sql`SELECT * FROM stock_movements`)).toEqual(before);expect(db.all(sql`SELECT stock_quantity FROM products`)).toEqual([{stock_quantity:0}]);
 });
});
