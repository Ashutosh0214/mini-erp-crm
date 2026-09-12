import { all, api, get } from './api';
import type { CustomerOrder, InternalTransfer, Inventory, Location, Page, Product, User, WorkOrder, WorkOrderStatus } from '../types';
export const operationsApi = {
  locations: async () => (await get<Location[]>('/locations')).data,
  assignees: async () => (await get<User[]>('/work-order-assignees')).data,
  products: () => all<Product>('/products'),
  inventory: () => all<Inventory>('/inventory'),
  workOrders: async (page: number) => (await get<Page<WorkOrder>>('/work-orders', { params: { page, limit: 10 } })).data,
  transfers: async (page: number) => (await get<Page<InternalTransfer>>('/transfers', { params: { page, limit: 10 } })).data,
  orders: async (page: number) => (await get<Page<CustomerOrder>>('/orders', { params: { page, limit: 10 } })).data,
  createWorkOrder: async (data: { productId: string; locationId: string; requiredQuantity: number; assignedUserId: string }) => (await api.post<WorkOrder>('/work-orders', data)).data,
  updateWorkOrder: async (id: string, status: WorkOrderStatus) => (await api.put<WorkOrder>(`/work-orders/${id}/status`, { status })).data,
  createTransfer: async (data: { productId: string; sourceLocationId: string; destinationLocationId: string; batch: string; quantity: number }) => (await api.post<InternalTransfer>('/transfers', data)).data,
  transferAction: async (id: string, action: 'dispatch' | 'receive') => (await api.post<InternalTransfer>(`/transfers/${id}/${action}`)).data,
  reserve: async (data: { idempotencyKey: string; items: { inventoryId: string; quantity: number }[] }) => (await api.post<CustomerOrder>('/orders', data)).data,
  adjust: async (data: { productId: string; locationId: string; batch: string; quantity: number; type: 'IN' | 'OUT'; reason: string; idempotencyKey: string }) => (await api.post('/inventory/movements', data)).data,
};
