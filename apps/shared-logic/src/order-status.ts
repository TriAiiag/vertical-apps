export enum OrderStatus {
    PENDING_HARVEST = 'PENDING_HARVEST',
    IN_VERIFICATION = 'IN_VERIFICATION',
    HARVESTED = 'HARVESTED',
    OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
    COMPLETED = 'COMPLETED',
    CANCELLED = 'CANCELLED'
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
    [OrderStatus.PENDING_HARVEST]: '🌱 Pending',
    [OrderStatus.IN_VERIFICATION]: '🔬 Verifying',
    [OrderStatus.HARVESTED]: '📦 Harvested',
    [OrderStatus.OUT_FOR_DELIVERY]: '🚚 On the Way',
    [OrderStatus.COMPLETED]: '✅ Delivered',
    [OrderStatus.CANCELLED]: '❌ Cancelled',
};

export const ORDER_STATUS_COLORS: Record<OrderStatus, string> = {
    [OrderStatus.PENDING_HARVEST]: 'bg-amber-100 text-amber-800',
    [OrderStatus.IN_VERIFICATION]: 'bg-blue-100 text-blue-800',
    [OrderStatus.HARVESTED]: 'bg-emerald-50 text-emerald-600',
    [OrderStatus.OUT_FOR_DELIVERY]: 'bg-purple-100 text-purple-800',
    [OrderStatus.COMPLETED]: 'bg-emerald-100 text-emerald-800',
    [OrderStatus.CANCELLED]: 'bg-red-100 text-red-800',
};
