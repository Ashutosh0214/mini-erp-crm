export type Role = 'Admin' | 'Sales' | 'Warehouse' | 'Operations' | 'Accounts';
export interface User { id: string; email: string; role: Role }
export interface Page<T> { data: T[]; total: number; page: number; limit: number; totalPages: number }
export interface FollowUp { id: string; notes: string; followUpDate: string | null; createdBy: string; createdAt: string }
export interface Customer { id: string; customerName: string; mobile: string; email: string; businessName: string; gstNumber: string | null; customerType: 'Retail' | 'Wholesale' | 'Distributor'; address: string; status: 'Lead' | 'Active' | 'Inactive'; followUpDate: string | null; notes: string; followups?: FollowUp[] }
export interface Product { id: string; productName: string; sku: string; category: string; unitPrice: string | number; currentStock: number; minimumStock: number; warehouseLocation: string }
export interface Movement { id: string; productId: string; quantity: number; movementType: 'IN' | 'OUT'; reason: string; createdBy: string; createdAt: string }
export interface ChallanItem { id: string; productId: string; productNameSnapshot: string; skuSnapshot: string; unitPriceSnapshot: string | number; quantity: number }
export interface Challan { id: string; challanNumber: string; customerId: string; customer?: Customer; totalQuantity: number; status: 'Draft' | 'Confirmed' | 'Cancelled'; createdBy: string; createdAt: string; items: ChallanItem[] }
export interface Location { id: string; name: string; code: string | null; createdAt: string; updatedAt: string }
export interface Inventory { id: string; productId: string; locationId: string; batch: string; physicalQuantity: number; reservedQuantity: number; availableQuantity: number; product: Product; location: Location; createdAt: string; updatedAt: string }
export type WorkOrderStatus = 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED';
export interface WorkOrder { id: string; workOrderNumber: string; locationId: string; productId: string; requiredQuantity: number; assignedUserId: string; status: WorkOrderStatus; createdBy: string; createdAt: string; updatedAt: string; availableQuantity: number; shortageQuantity: number }
export interface InternalTransfer { id: string; transferNumber: string; sourceLocationId: string; destinationLocationId: string; productId: string; batch: string; quantity: number; status: 'REQUESTED' | 'DISPATCHED' | 'RECEIVED'; createdBy: string; dispatchedAt: string | null; receivedAt: string | null; createdAt: string; updatedAt: string }
export interface CustomerOrderItem { id: string; orderId: string; inventoryId: string; productId: string; locationId: string; batch: string; quantity: number }
export interface CustomerOrder { id: string; orderNumber: string; idempotencyKey: string; createdBy: string; status: 'RESERVED'; createdAt: string; updatedAt: string; items: CustomerOrderItem[] }
