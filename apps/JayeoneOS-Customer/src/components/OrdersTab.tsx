import React, { useState } from 'react';
import { Clock, ShoppingBag, ChevronRight } from 'lucide-react';
import { OrderStatus, ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from '@jayeone/shared-logic';
import { fetchWithRetry } from '../lib/fetchWithRetry';

interface Order {
  id: string;
  total_amount: number;
  status: OrderStatus;
  created_at: string;
}

interface OrdersTabProps {
  orderHistory: Order[];
  isLoading: boolean;
  onTrack: (id: string) => void;
  onBrowse: () => void;
  GATEWAY: string;
  authToken: string | null;
  userPhone: string;
  fetchOrderHistory: (phone: string) => void;
}

export const OrdersTab: React.FC<OrdersTabProps> = ({ orderHistory, isLoading, onTrack, onBrowse, GATEWAY, authToken, userPhone, fetchOrderHistory }) => {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelStatus, setCancelStatus] = useState<{ id: string; text: string; isError?: boolean } | null>(null);

  const handleCancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    setCancelStatus(null);
    try {
      const res = await fetchWithRetry(`${GATEWAY}/api/orders/${orderId}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
        },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCancelStatus({ id: orderId, text: 'Order cancelled successfully.' });
        fetchOrderHistory(userPhone);
      } else {
        setCancelStatus({ id: orderId, text: data.error || 'Could not cancel order.', isError: true });
      }
    } catch {
      setCancelStatus({ id: orderId, text: 'Network error. Try again.', isError: true });
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="space-y-4 animate-fade-in">
      <h2 className="text-lg font-bold flex items-center gap-2">
        <Clock size={20} className="text-emerald-600" /> My Orders
      </h2>
      {isLoading ? (
        [1,2,3].map(i => (
          <div key={i} className="premium-card space-y-3">
            <div className="h-5 w-1/2 skeleton rounded-md" />
            <div className="h-4 w-1/3 skeleton rounded-md opacity-60" />
          </div>
        ))
      ) : orderHistory.length === 0 ? (
        <div className="py-20 text-center space-y-4 bg-stone-50 rounded-[2rem] border border-stone-100">
          <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto shadow-sm">
            <ShoppingBag size={32} className="text-stone-300" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold">No orders yet</p>
            <p className="text-xs text-stone-400">Shop from the Market tab to see your orders here.</p>
          </div>
          <button 
            onClick={onBrowse} 
            aria-label="Browse Market"
            className="text-[10px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-2 mx-auto"
          >
            Browse Market <ChevronRight size={14} />
          </button>
        </div>
      ) : (
        orderHistory.map(order => {
          return (
            <div key={order.id} className="premium-card space-y-2">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-sm font-bold">₹{Number(order.total_amount).toFixed(2)}</p>
                  <p className="text-[10px] text-stone-400 font-medium mt-1">
                    {new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`text-[9px] font-black uppercase tracking-widest px-3 py-1 rounded-full ${ORDER_STATUS_COLORS[order.status] || 'bg-stone-100 text-stone-600'}`}>
                    {ORDER_STATUS_LABELS[order.status] || order.status}
                  </span>
                  <button 
                    onClick={() => onTrack(order.id)} 
                    aria-label={`Track order ${order.id}`}
                    className="text-[9px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-1"
                  >
                      Track <ChevronRight size={10} />
                  </button>
                  {(order.status === 'PENDING' || order.status === 'CONFIRMED') && (
                      <button
                          onClick={() => handleCancelOrder(order.id)}
                          disabled={cancellingId === order.id}
                          aria-label={`Cancel order ${order.id}`}
                          className="text-[9px] font-black uppercase tracking-widest text-red-400 hover:text-red-300 transition-colors disabled:opacity-50"
                      >
                          {cancellingId === order.id ? 'Cancelling...' : 'Cancel'}
                      </button>
                  )}
                </div>
              </div>
              {cancelStatus && cancelStatus.id === order.id && (
                <p role="status" className={`text-[10px] font-medium pt-1 ${cancelStatus.isError ? 'text-red-500' : 'text-emerald-600'}`}>
                  {cancelStatus.text}
                </p>
              )}
            </div>
          );
        })
      )}
    </section>
  );
};
