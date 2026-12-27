import type { DbClient } from "../db/client";
import { createEbayStatementRepository } from "../repositories/ebay-statement/factory";
import { createMarketplaceReportRepository } from "../repositories/marketplace-report/factory";
import { previewEbayReportSalesUseCase, processEbayReportSalesUseCase, resolveEbayReportSaleUseCase, type EbayReportSalesDeps } from "../use-cases/marketplace-report/ebaySales";
import { createMarketplaceReportOrder } from "./orders";

function deps(db: DbClient): EbayReportSalesDeps {
  const driver = (process.env.DATABASE_DRIVER as string) || "sqlite";
  const statements = createEbayStatementRepository(driver, db);
  return {
    repository: createMarketplaceReportRepository(driver, db),
    listStatementRows: () => statements.listRows(),
    orders: {
      createOrder: async (input) => {
        const order = await createMarketplaceReportOrder(db, { ...input, items: [{ productId: input.productId, unitPriceEur: input.unitPriceEur }] });
        return { id: String(order.id) };
      },
    },
  };
}

export const previewEbayReportSales = (db: DbClient) => previewEbayReportSalesUseCase(deps(db));
export const processEbayReportSales = (db: DbClient) => processEbayReportSalesUseCase(deps(db));
export const resolveEbayReportSale = (db: DbClient, id: string, action: { type: "confirm"; productId: string } | { type: "not_in_erp" }) => resolveEbayReportSaleUseCase(deps(db), id, action);
