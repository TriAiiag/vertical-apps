import React from 'react';
import { motion } from 'framer-motion';
import { MapPin, MessageCircle, ShoppingBag } from 'lucide-react';
import { TrustBadge } from './TrustBadge';
import type { TrustStatus } from './TrustBadge';

export interface ProduceItem {
  id: string;
  name: string;
  source: string;
  price: number;
  unit: string;
  status: TrustStatus;
  aiConfidence: number | null;
  image?: string;
  imageAlt: string;
  acousticNote?: string;
  isOutOfStock?: boolean;
}

interface ProductCardProps {
  item: ProduceItem;
  idx: number;
  onAddToCart: (item: ProduceItem) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ item, idx, onAddToCart }) => {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.1 }}
      className={`premium-card group ${item.isOutOfStock ? 'opacity-70 grayscale-[0.8]' : ''}`}
    >
      <div className="aspect-square rounded-2xl bg-stone-100 mb-4 overflow-hidden relative">
        {item.image ? (
            <img src={item.image} alt={item.imageAlt} className="w-full h-full object-cover transition-transform group-hover:scale-105" />
        ) : (
            <div className="w-full h-full bg-gradient-to-br from-stone-50 to-stone-200 flex items-center justify-center text-stone-300 font-bold uppercase tracking-tighter text-sm">
                {item.imageAlt}
            </div>
        )}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          <TrustBadge status={item.status} score={item.aiConfidence} />
        </div>
        {item.isOutOfStock && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <span className="bg-white/90 text-stone-900 text-xs font-black uppercase tracking-widest px-4 py-2 rounded-full shadow-lg backdrop-blur-sm">
              Sold Out
            </span>
          </div>
        )}
      </div>
      
      <div className="space-y-1">
        <h4 className="text-sm font-bold truncate">{item.name}</h4>
        <p className="text-[10px] text-stone-400 font-medium flex items-center gap-1 italic">
          <MapPin size={8} /> {item.source}
        </p>
        {item.acousticNote && (
          <div className="mt-2 p-2 bg-stone-50 rounded-xl border border-stone-100 flex gap-2 items-start">
            <MessageCircle size={10} className="text-stone-400 mt-0.5 flex-shrink-0" />
            <p className="text-[9px] text-stone-500 leading-tight line-clamp-2">"{item.acousticNote}"</p>
          </div>
        )}
      </div>

      <div className="flex justify-between items-center mt-4">
        <div className="flex flex-col">
          {/* Phase 0a: price is integer paise from /api/public/products */}
          <span className="text-sm font-bold text-stone-900">₹{(Number(item.price) / 100).toFixed(2)}</span>
          <span className="text-[10px] text-stone-400 font-medium">/ {item.unit}</span>
        </div>
        <button 
          onClick={() => !item.isOutOfStock && onAddToCart(item)}
          disabled={item.isOutOfStock}
          className={`p-2 rounded-xl border border-stone-100 flex items-center justify-center transition-all shadow-sm ${
            item.isOutOfStock 
              ? 'bg-stone-100 text-stone-400 cursor-not-allowed' 
              : 'bg-stone-50 text-emerald-600 hover:bg-emerald-600 hover:text-white'
          }`}
        >
          <ShoppingBag size={18} />
        </button>
      </div>
    </motion.div>
  );
};

