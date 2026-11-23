import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import type { ProduceItem } from '../components/ProductCard';
import type { OrderHistoryItem, CheckoutRequestPayload } from '@jayeone/shared-logic';
import { PaymentMethod } from '@jayeone/shared-logic';
import { fetchWithRetry } from '../lib/fetchWithRetry';

export interface OrderStatus {
  stage: 'harvest' | 'verification' | 'dispatch' | 'delivery';
  label: string;
  timestamp: string;
  id?: string;
}

interface RazorpayWindow extends Window {
  Razorpay: unknown;
}

export function useCustomerApp() {
  const [activeTab, setActiveTab] = useState<'market' | 'orders' | 'vitality'>('market');
  const [searchQuery, setSearchQuery] = useState('');
  const [newHarvest, setNewHarvest] = useState<ProduceItem[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<{item: ProduceItem, qty: number}[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem('jayeone_cart');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  useEffect(() => {
    localStorage.setItem('jayeone_cart', JSON.stringify(cart));
  }, [cart]);
  const [disputeOrder, setDisputeOrder] = useState<{ id: string; farmerId?: string } | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [orderHistory, setOrderHistory] = useState<OrderHistoryItem[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderHistoryError, setOrderHistoryError] = useState(false);
  const [accountUnlinked, setAccountUnlinked] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const currentBuyer = useRef<string | null>(null);
  const currentToken = useRef<string | null>(null);
  const orderRequest = useRef<AbortController | null>(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutData, setCheckoutData] = useState({ name: '', phone: '', address: '' });
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  useEffect(() => {
    if (showCheckout) {
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [showCheckout]);

  const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL;
  if (!GATEWAY_URL && import.meta.env.PROD) throw new Error('VITE_GATEWAY_URL must be set in production');
  const GATEWAY = GATEWAY_URL || 'http://localhost:3000';

  const fetchOrderHistory = useCallback(async () => {
    if (!authToken || currentToken.current !== authToken) return;
    orderRequest.current?.abort();
    const request = new AbortController();
    orderRequest.current = request;
    setOrdersLoading(true);
    setOrderHistoryError(false);
    try {
      const response = await fetchWithRetry(`${GATEWAY}/api/orders/status`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        credentials: 'omit',
        signal: request.signal,
      });
      if (!response.ok) throw new Error('Order history unavailable');
      const data = await response.json();
      if (request.signal.aborted) return;
      setOrderHistory(data.orders ?? []);
      setAccountUnlinked(data.accountLinked === false);
      const order = data.order as OrderHistoryItem | null;
      const stages: Record<string, OrderStatus['stage']> = {
        PENDING_HARVEST: 'harvest',
        IN_VERIFICATION: 'verification',
        OUT_FOR_DELIVERY: 'dispatch',
        COMPLETED: 'delivery',
      };
      setActiveOrder(order ? {
        stage: stages[order.status] || 'verification',
        label: order.status.replace(/_/g, ' '),
        timestamp: new Date(order.created_at).toLocaleTimeString(),
        id: order.id,
      } : null);
    } catch {
      if (!request.signal.aborted) setOrderHistoryError(true);
    } finally {
      if (!request.signal.aborted) setOrdersLoading(false);
    }
  }, [GATEWAY, authToken]);

  const fetchProducts = useCallback((query?: string) => {
    setLoading(true);
    setError(null);
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    fetchWithRetry(`${GATEWAY}/api/public/products${qs}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`Products request failed: ${r.status}`);
        return r.json();
      })
      .then(d => { 
        if (d.success && d.products) {
          setNewHarvest(d.products);
        } else {
          setError(d.error || "Failed to load products");
        }
      })
      .catch((e) => {
        console.error(e);
        setError("Can't load products. Check your internet and try again.");
      })
      .finally(() => setLoading(false));
  }, [GATEWAY]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      const token = session?.access_token ?? null;
      if (currentToken.current !== token) orderRequest.current?.abort();
      if (currentBuyer.current !== userId) {
        setOrderHistory([]);
        setActiveOrder(null);
        setOrderHistoryError(false);
        setAccountUnlinked(false);
        setDisputeOrder(null);
      }
      if (!token) setOrdersLoading(false);
      currentBuyer.current = userId;
      currentToken.current = token;
      setAuthToken(token);
      setAuthLoading(false);
    });
    return () => {
      subscription.unsubscribe();
      orderRequest.current?.abort();
    };
  }, []);

  useEffect(() => {
    const handler = setTimeout(() => {
      fetchProducts(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery, fetchProducts]);

  useEffect(() => {
    void fetchOrderHistory();
  }, [fetchOrderHistory]);

  const addToCart = (item: ProduceItem) => {
    setCart(prev => {
      const existing = prev.find(i => i.item.id === item.id);
      if (existing) return prev.map(i => i.item.id === item.id ? { ...i, qty: i.qty + 1 } : i);
      return [...prev, { item, qty: 1 }];
    });
  };

  const calculateTotal = useCallback(() => {
    return cart.reduce((acc, curr) => acc + (curr.item.price * curr.qty), 0);
  }, [cart]);

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if ((window as unknown as RazorpayWindow).Razorpay) { resolve(true); return; }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleCheckout = async () => {
    setCheckoutError(null); // ← clear stale errors on retry
    if (!checkoutData.name || !checkoutData.phone || !checkoutData.address) {
      setCheckoutError("Please fill in your name, WhatsApp number, and delivery address.");
      return;
    }
    
    setIsCheckingOut(true);
    try {
      // C5 FIX: Use session-level idempotency key to prevent double-charge on retry
      // r133: the body is typed against @jayeone/shared-logic's
      // CheckoutRequestPayload — the client-side mirror of the gateway's
      // zod schema (compile-time sync across web / SPA / farmer app).
      const checkoutPayload: CheckoutRequestPayload = {
        customerName: checkoutData.name,
        customerPhone: checkoutData.phone,
        customerAddress: checkoutData.address,
        items: cart.map(c => ({
          id: c.item.id,
          name: c.item.name,
          quantity: c.qty,
          individualPrice: c.item.price
        })),
        totalAmount: calculateTotal(),
        // Phase 0a: integer paise — fixed ₹10 support tip = 1000p
        farmerTip: 1000,
        // r128 (C1 fix): pin the online rail explicitly — this app opens
        // Razorpay checkout after order creation, so the order must be
        // RAZORPAY/PENDING regardless of any future default change.
        paymentMethod: PaymentMethod.RAZORPAY
      };
      const response = await fetchWithRetry(`${GATEWAY}/api/orders/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify(checkoutPayload)
      });

      const data = await response.json();

      if (!data.success) {
        setCheckoutError(data.error || 'Checkout failed. Please try again.');
        setIsCheckingOut(false);
        return;
      }

      if (data.razorpayOrderId && !data.razorpayOrderId.startsWith('rzp_test_')) {
        const scriptLoaded = await loadRazorpayScript();
        if (!scriptLoaded) {
          setCheckoutError('Payment gateway failed to load. Please refresh and try again.');
          setIsCheckingOut(false);
          return;
        }

        const rzpKey = data.razorpayKeyId || import.meta.env.VITE_RAZORPAY_KEY_ID || '';
        // Phase 0a: verifiedTotal and farmerTip are already INTEGER PAISE —
        // the old ×100 here assumed rupees from the server and would have
        // charged 100× the verified total.
        const totalPaise = Math.round(data.verifiedTotal + (data.farmerTip ?? 1000));

        interface RazorpayResponse {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }

        const rzp = new ((window as unknown as RazorpayWindow).Razorpay as { new (config: unknown): { open: () => void } })( {
          key: rzpKey,
          amount: totalPaise,
          currency: 'INR',
          name: 'Jayeone Farms',
          description: 'Fresh Natural Vegetables — AI-scanned',
          order_id: data.razorpayOrderId,
          prefill: {
            name: checkoutData.name,
            contact: checkoutData.phone,
          },
          theme: { color: '#059669' },
          handler: async (response: RazorpayResponse) => {
            try {
              const verifyRes = await fetchWithRetry(`${GATEWAY}/api/orders/payment-verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature
                })
              });
              const verifyData = await verifyRes.json();
              if (verifyData.success) {
                setOrderSuccess(data.orderId);
                setCart([]);
                setShowCheckout(false);
                void fetchOrderHistory();
              } else {
                setCheckoutError("Payment verification failed. Please contact support if money was deducted.");
              }
            } catch (err) {
              console.error("Verification error:", err);
              setCheckoutError("Critical error during payment verification.");
            } finally {
              setIsCheckingOut(false);
            }
          },
          modal: {
            ondismiss: () => {
              console.warn('Payment was cancelled.');
              setIsCheckingOut(false);
            }
          }
        });
        rzp.open();
      } else {
        setOrderSuccess(data.orderId);
        setCart([]);
        setShowCheckout(false);
        void fetchOrderHistory();
        setIsCheckingOut(false);
      }
    } catch (err) {
      console.error('[Checkout] Unhandled error:', err);
      setCheckoutError('A network error occurred. Please check your connection and try again.');
      setIsCheckingOut(false);
    }
  };

  return {
    activeTab, setActiveTab,
    searchQuery, setSearchQuery,
    checkoutError, setCheckoutError,
    newHarvest,
    activeOrder,
    loading,
    error,
    cart,
    disputeOrder, setDisputeOrder,
    authToken,
    orderHistory,
    ordersLoading,
    orderHistoryError,
    accountUnlinked,
    authLoading,
    showCheckout, setShowCheckout,
    isCheckingOut,
    checkoutData, setCheckoutData,
    orderSuccess, setOrderSuccess,
    GATEWAY,
    fetchProducts,
    addToCart,
    calculateTotal,
    handleCheckout,
    fetchOrderHistory
  };
}
