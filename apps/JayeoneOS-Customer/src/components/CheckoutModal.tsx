import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Loader2 } from 'lucide-react';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  checkoutData: { name: string; phone: string; address: string };
  setCheckoutData: (data: { name: string; phone: string; address: string }) => void;
  isCheckingOut: boolean;
  onCheckout: () => void;
  total: number;
  checkoutError: string | null;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  checkoutData,
  setCheckoutData,
  isCheckingOut,
  onCheckout,
  total,
  checkoutError
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-stone-900/80 backdrop-blur-sm"
          />
          <motion.div 
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            className="relative w-full max-w-lg bg-white rounded-t-[2.5rem] sm:rounded-[2.5rem] px-8 pt-8 pb-[max(2rem,env(safe-area-inset-bottom,0px))] space-y-6 shadow-2xl"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-black tracking-tight text-stone-900">Direct Checkout</h2>
              <button onClick={onClose} className="p-2 bg-stone-100 rounded-full text-stone-400 hover:text-stone-900">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Your Full Name</label>
                <input 
                  type="text" 
                  placeholder="e.g. Kranthi Kumar" 
                  className="w-full px-5 py-4 bg-stone-50 border border-stone-100 rounded-2xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                  value={checkoutData.name}
                  onChange={e => setCheckoutData({...checkoutData, name: e.target.value})}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">WhatsApp Number</label>
                <input 
                  type="tel" 
                  placeholder="+91 98765 43210" 
                  className="w-full px-5 py-4 bg-stone-50 border border-stone-100 rounded-2xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                  value={checkoutData.phone}
                  onChange={e => setCheckoutData({...checkoutData, phone: e.target.value})}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">Delivery Address</label>
                <textarea 
                  placeholder="Street, Area, Landmark..." 
                  rows={3}
                  className="w-full px-5 py-4 bg-stone-50 border border-stone-100 rounded-2xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all resize-none"
                  value={checkoutData.address}
                  onChange={e => setCheckoutData({...checkoutData, address: e.target.value})}
                />
              </div>
            </div>

            <div className="bg-emerald-50 rounded-2xl p-4 flex justify-between items-center border border-emerald-100">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Farmer Support Tip</p>
                <p className="text-xs text-emerald-700 font-medium">Auto-applied for trace maintenance</p>
              </div>
              <p className="font-bold text-emerald-900">₹10</p>
            </div>

            {checkoutError && (
              <div
                role="alert"
                className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 font-medium"
              >
                ⚠️ {checkoutError}
              </div>
            )}

            <button 
              disabled={isCheckingOut}
              onClick={onCheckout}
              className="w-full bg-stone-900 text-white rounded-2xl py-5 font-black uppercase tracking-widest hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-xl shadow-stone-900/20 flex items-center justify-center gap-3"
            >
              {isCheckingOut ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Opening Payment...
                </>
              ) : (
                <>Pay ₹{((total + 1000) / 100).toFixed(2)} · Proceed</>
              )}
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
