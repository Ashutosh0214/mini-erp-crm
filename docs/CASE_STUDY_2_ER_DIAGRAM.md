# Case Study 2 ER Diagram

Generated from the actual Prisma schema. Required foreign keys use one-to-many relationships; no optional feature models are included.

```mermaid
erDiagram
  User {
    String id PK
    String email UK
    String passwordHash
    Role role
  }
  Location {
    String id PK
    String name UK
    String code UK
    DateTime createdAt
    DateTime updatedAt
  }
  Product {
    String id PK
    String productName
    String sku UK
    String category
    Decimal unitPrice
    Int currentStock
    Int minimumStock
    String warehouseLocation
    DateTime createdAt
    DateTime updatedAt
  }
  Inventory {
    String id PK
    String productId FK
    String locationId FK
    String batch
    Int physicalQuantity
    Int reservedQuantity
    DateTime createdAt
    DateTime updatedAt
  }
  InventoryTransaction {
    String id PK
    String inventoryId FK
    Int quantity
    InventoryTransactionType type
    String reason
    String referenceType
    String referenceId
    String idempotencyKey UK
    String createdBy FK
    DateTime createdAt
  }
  WorkOrder {
    String id PK
    String workOrderNumber UK
    String locationId FK
    String productId FK
    Int requiredQuantity
    String assignedUserId FK
    WorkOrderStatus status
    String createdBy FK
    DateTime createdAt
    DateTime updatedAt
  }
  InternalTransfer {
    String id PK
    String transferNumber UK
    String sourceLocationId FK
    String destinationLocationId FK
    String productId FK
    String batch
    Int quantity
    TransferStatus status
    String createdBy FK
    DateTime dispatchedAt
    DateTime receivedAt
    DateTime createdAt
    DateTime updatedAt
  }
  CustomerOrder {
    String id PK
    String orderNumber UK
    String idempotencyKey UK
    String createdBy FK
    OrderStatus status
    DateTime createdAt
    DateTime updatedAt
  }
  CustomerOrderItem {
    String id PK
    String orderId FK
    String inventoryId FK
    String productId
    String locationId
    String batch
    Int quantity
  }
  Product ||--o{ Inventory : "productId"
  Location ||--o{ Inventory : "locationId"
  Inventory ||--o{ InventoryTransaction : "inventoryId"
  User ||--o{ InventoryTransaction : "createdBy"
  Location ||--o{ WorkOrder : "locationId"
  Product ||--o{ WorkOrder : "productId"
  User ||--o{ WorkOrder : "assignedUserId"
  User ||--o{ WorkOrder : "createdBy"
  Location ||--o{ InternalTransfer : "sourceLocationId"
  Location ||--o{ InternalTransfer : "destinationLocationId"
  Product ||--o{ InternalTransfer : "productId"
  User ||--o{ InternalTransfer : "createdBy"
  User ||--o{ CustomerOrder : "createdBy"
  CustomerOrder ||--o{ CustomerOrderItem : "orderId"
  Inventory ||--o{ CustomerOrderItem : "inventoryId"
```

Inventory is unique on (productId, locationId, batch). InventoryTransaction has a unique idempotencyKey and unique (referenceType, referenceId, inventoryId, type). CustomerOrderItem is unique on (orderId, inventoryId).

CustomerOrderItem.productId/locationId/batch are immutable snapshots copied by the API; they are **not separate Prisma foreign keys**. Its Inventory relation identifies the authoritative bucket. Available and shortage quantities are derived, not stored. Product.currentStock is a compatibility cache of total physical stock. The actual schema includes User.passwordHash, but APIs never return it. Existing Customer, FollowUp, Challan, ChallanItem and StockMovement models remain in the project; omitted here to focus on Case Study 2.

Nullable fields shown without Mermaid type suffixes: Location.code, InternalTransfer.dispatchedAt, and InternalTransfer.receivedAt. The Prisma schema remains the authority for nullability.
