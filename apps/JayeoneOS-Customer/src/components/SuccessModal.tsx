import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check } from 'lucide-react';

interface SuccessModalProps {
  orderId: string | null;
  onClose: () => void;
}

export const SuccessModal: React.FC<SuccessModalProps> = ({ orderId, onClose }) => {
  return (
    <AnimatePresence>
      {orderId && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-6">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-stone-900/90 backdrop-blur-md"
          />
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="relative w-full max-w-sm bg-white rounded-[3rem] p-10 text-center space-y-6"
          >
            <div className="w-20 h-20 bg-emerald-500 rounded-full flex items-center justify-center mx-auto shadow-2xl shadow-emerald-500/30">
              <Check size={40} className="text-white" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-black text-stone-900">Order Placed!</h2>
              <p className="text-stone-500 text-sm">Your fresh harvest is being verified by the Arbiter AI.</p>
            </div>
            <div className="bg-stone-50 rounded-2xl p-4 border border-stone-100">
              <p className="text-[10px] font-black uppercase tracking-widest text-stone-400 mb-1">Order Tracking ID</p>
              <code className="text-sm font-bold text-stone-900">{orderId.slice(0, 12).toUpperCase()}</code>
            </div>
            <button 
              onClick={onClose}
              className="w-full py-4 bg-stone-100 text-stone-900 rounded-2xl font-bold hover:bg-stone-200 transition-all"
            >
              Back to Marketplace
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
