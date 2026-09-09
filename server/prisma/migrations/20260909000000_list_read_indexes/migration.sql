-- Match the mixed-direction sort used by paginated lists, including the ID
-- tie-breaker. Existing unique SKU/challan-number indexes remain unchanged.
CREATE INDEX "Customer_createdAt_id_idx" ON "Customer"("createdAt" DESC, "id" ASC);
CREATE INDEX "Product_createdAt_id_idx" ON "Product"("createdAt" DESC, "id" ASC);
CREATE INDEX "StockMovement_createdAt_id_idx" ON "StockMovement"("createdAt" DESC, "id" ASC);
CREATE INDEX "StockMovement_productId_createdAt_id_idx" ON "StockMovement"("productId", "createdAt" DESC, "id" ASC);
CREATE INDEX "Challan_createdAt_id_idx" ON "Challan"("createdAt" DESC, "id" ASC);

-- These indexes are covered by the new indexes' leading columns.
DROP INDEX "StockMovement_productId_createdAt_idx";
DROP INDEX "Challan_createdAt_idx";
