"use client";

import type { SyntheticEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { AddToCartButton } from "./add-to-cart-button";

export function CompactProductCard({ product, priority = false }: { product: any; priority?: boolean }) {
  // Safe defaults
  const image = product.image || "https://images.unsplash.com/photo-1592150621344-828ec1890205?auto=format&fit=crop&w=400&q=80";
  // Phase 0a: price_per_unit is integer paise — render rupees.
  const pricePaise = product.price_per_unit || product.price || 0;
  
  return (
    <div className="bg-[#1c1c1e] border border-white/5 rounded-2xl overflow-hidden hover:border-emerald-500/30 transition-all flex flex-col h-full">
      <div className="relative w-full aspect-square bg-neutral-900">
        <Image
          src={image}
          alt={product.name}
          fill
          priority={priority}
          className="object-cover"
          sizes="(max-width: 640px) 50vw, 33vw"
          onError={(e: SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.display = "none"; }}
        />
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-800 -z-10">
            <span className="text-3xl">🌿</span>
        </div>
        {/* Verification badge */}
        <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md rounded-full px-2 py-1 flex items-center gap-1 border border-white/10">
          <ShieldCheck size={10} className="text-emerald-400" />
          <span className="text-[8px] font-black uppercase tracking-widest text-emerald-400">Verified</span>
        </div>
      </div>
      
      <div className="p-3 flex flex-col flex-1 justify-between gap-3">
        <div>
          <h3 className="text-white font-bold text-sm leading-tight line-clamp-1">{product.name}</h3>
          <p className="text-emerald-400 font-black text-sm mt-0.5">₹{(pricePaise / 100).toFixed(2)}<span className="text-[10px] text-neutral-500 font-normal">/{product.unit || 'kg'}</span></p>
        </div>
        
        <AddToCartButton 
            productId={product.id}
            productName={product.name}
            individualPrice={pricePaise}
            teamPrice={product.team_price || pricePaise}
            unit={product.unit || 'kg'}
        />
      </div>
    </div>
  );
}
