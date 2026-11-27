import React from 'react';
import { Clock, ShoppingBag, ChevronRight } from 'lucide-react';

import { OrderStatus, ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from '@jayeone/shared-logic';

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
  historyError: boolean;
  accountUnlinked: boolean;
  fetchOrderHistory: () => void;
}

export const OrdersTab: React.FC<OrdersTabProps> = ({ orderHistory, isLoading, onTrack, onBrowse, GATEWAY, authToken, historyError, accountUnlinked, fetchOrderHistory }) => {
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
      ) : !authToken || accountUnlinked ? (
        <div className="premium-card space-y-2">
          <p>{authToken
            ? 'ఈ ఖాతాకు ఆర్డర్‌లు లింక్ కాలేదు. / No orders are linked to this account.'
            : 'ఆర్డర్‌లను చూడటానికి OTPతో సైన్ ఇన్ చేయండి. / Sign in with OTP to see your orders.'}</p>
          <a href={`${GATEWAY}/login?redirectTo=/account`} className="font-semibold text-emerald-700">
            స్టోర్ ఖాతాను తెరవండి / Open storefront account
          </a>
          {authToken && <p>పాత గెస్ట్ ఆర్డర్ కోసం సహాయం పొందండి. / <a href="mailto:hello@triaiiag.com" className="underline">Contact support</a> for an earlier guest order.</p>}
        </div>
      ) : historyError ? (
        <div className="premium-card space-y-2" role="status">
          <p>ఆర్డర్‌లను తెరవలేకపోయాం. / Could not load orders.</p>
          <button type="button" onClick={fetchOrderHistory} className="font-semibold text-emerald-700">
            మళ్లీ ప్రయత్నించండి / Retry
          </button>
        </div>
      ) : orderHistory.length === 0 ? (
        <div className="py-20 text-center space-y-4 bg-stone-50 rounded-[2rem] border border-stone-100">
          <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto shadow-sm">
            <ShoppingBag size={32} className="text-stone-300" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold">No orders yet</p>
            <p className="text-xs text-stone-400">Shop from the Market tab to see your orders here.</p>
          </div>
          <button onClick={onBrowse} className="text-[10px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-2 mx-auto">
            Browse Market <ChevronRight size={14} />
          </button>
        </div>
      ) : (
        orderHistory.map(order => {
          return (
            <div key={order.id} className="premium-card flex justify-between items-center">
              <div>
                {/* Phase 0a: total_amount is integer paise */}
                <p className="text-sm font-bold">₹{(Number(order.total_amount) / 100).toFixed(2)}</p>
                <p className="text-[10px] text-stone-400 font-medium mt-1">
                  {new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-[9px] font-black uppercase tracking-widest px-3 py-1 rounded-full ${ORDER_STATUS_COLORS[order.status] || 'bg-stone-100 text-stone-600'}`}>
                  {ORDER_STATUS_LABELS[order.status] || order.status}
                </span>
                <button onClick={() => onTrack(order.id)} className="text-[9px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-1">
                    Track <ChevronRight size={10} />
                </button>
                {(order.status === OrderStatus.PENDING_HARVEST || order.status === OrderStatus.IN_VERIFICATION) && (
                    <button
                        onClick={async () => {
                            if (!confirm('Cancel this order?')) return;
                            try {
                                const res = await fetch(`${GATEWAY}/api/orders/${order.id}/cancel`, {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/json',
                                        ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
                                    },
                                });
                                const data = await res.json();
                                if (data.success) {
                                    alert('Order cancelled.');
                                    fetchOrderHistory();
                                } else {
                                    alert(data.error || 'Could not cancel order.');
                                }
                            } catch {
                                alert('Network error. Try again.');
                            }
                        }}
                        className="text-[9px] font-black uppercase tracking-widest text-red-400 hover:text-red-300 transition-colors"
                    >
                        Cancel
                    </button>
                )}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
};
