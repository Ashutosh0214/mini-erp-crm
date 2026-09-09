export type Role = 'Admin' | 'Sales' | 'Warehouse' | 'Accounts';
export interface User { id: string; email: string; role: Role }
export interface Page<T> { data: T[]; total: number; page: number; limit: number; totalPages: number }
export interface FollowUp { id: string; notes: string; followUpDate: string | null; createdBy: string; createdAt: string }
export interface Customer { id: string; customerName: string; mobile: string; email: string; businessName: string; gstNumber: string | null; customerType: 'Retail' | 'Wholesale' | 'Distributor'; address: string; status: 'Lead' | 'Active' | 'Inactive'; followUpDate: string | null; notes: string; followups?: FollowUp[] }
export interface Product { id: string; productName: string; sku: string; category: string; unitPrice: string | number; currentStock: number; minimumStock: number; warehouseLocation: string }
export interface Movement { id: string; productId: string; quantity: number; movementType: 'IN' | 'OUT'; reason: string; createdBy: string; createdAt: string }
export interface ChallanItem { id: string; productId: string; productNameSnapshot: string; skuSnapshot: string; unitPriceSnapshot: string | number; quantity: number }
export interface Challan { id: string; challanNumber: string; customerId: string; customer?: Customer; totalQuantity: number; status: 'Draft' | 'Confirmed' | 'Cancelled'; createdBy: string; createdAt: string; items: ChallanItem[] }
