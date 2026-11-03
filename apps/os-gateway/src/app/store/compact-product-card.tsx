"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { AddToCartButton } from "./add-to-cart-button";

export function CompactProductCard({ product, priority = false }: { product: any; priority?: boolean }) {
  const [imgError, setImgError] = useState(false);
  // Truth Pass: no shared stock-photo fallback. When the farmer has not
  // uploaded an image or when the image fails to load (404/network drop),
  // we render the honest placeholder below — never a fake photo, never a
  // black square that misrepresents the crop.
  const showFallback = !product.image || imgError;
  // Phase 0a: price_per_unit is integer paise — render rupees.
  const pricePaise = product.price_per_unit || product.price || 0;

  // r133 (#103): grid cards never linked to the product page — the PDP
  // (farmer identity, AI reasoning, nutrition, evidence frames — the trust
  // moat) existed one sitemap entry away but was unreachable from the
  // storefront grid (r125-D's biggest structural finding). Image and title
  // now link; the add-to-cart button stays outside the link so a cart tap
  // never navigates.
  return (
    <div className="bg-[#1c1c1e] border border-white/5 rounded-2xl overflow-hidden hover:border-emerald-500/30 transition-all flex flex-col h-full">
      <Link
        href={`/store/${product.id}`}
        className="relative w-full aspect-square bg-neutral-900 block"
        aria-label={`View ${product.name} details${
            product.arbiter_status === 'VERIFIED' || product.arbiter_status === 'SAFE'
                ? ' — Verified'
                : product.arbiter_status
                  ? ' — Under review'
                  : ''
        }`}
      >
        {!showFallback ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              priority={priority}
              className="object-cover"
              sizes="(max-width: 640px) 50vw, 33vw"
              onError={() => setImgError(true)}
            />
        ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-800">
                <span className="text-4xl" aria-hidden="true">🌿</span>
            </div>
        )}
        {/* Verification badge — Truth Pass: gated on real arbiter status,
            not unconditional. VERIFIED -> Verified; anything else ->
            neutral "Under review"; unknown -> no badge. */}
        {product.arbiter_status === 'VERIFIED' || product.arbiter_status === 'SAFE' ? (
            <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md rounded-full px-2 py-1 flex items-center gap-1 border border-white/10">
                <ShieldCheck size={10} className="text-emerald-400" />
                <span className="text-[8px] font-black uppercase tracking-widest text-emerald-400">Verified</span>
            </div>
        ) : product.arbiter_status ? (
            <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md rounded-full px-2 py-1 flex items-center gap-1 border border-white/10">
                <ShieldCheck size={10} className="text-neutral-400" />
                <span className="text-[8px] font-black uppercase tracking-widest text-neutral-400">Under review</span>
            </div>
        ) : null}
      </Link>

      <div className="p-3 flex flex-col flex-1 justify-between gap-3">
        <Link href={`/store/${product.id}`} className="block">
          <h3 className="text-white font-bold text-sm leading-tight line-clamp-1">
            {product.name}
            {product.name_telugu && (
              <span className="text-neutral-400 font-normal text-xs ml-1.5 tracking-normal">
                ({product.name_telugu})
              </span>
            )}
          </h3>
          <p className="text-emerald-400 font-black text-sm mt-0.5">₹{(pricePaise / 100).toFixed(2)}<span className="text-[10px] text-neutral-500 font-normal">/{product.unit || 'kg'}</span></p>
        </Link>

        <AddToCartButton
            productId={product.id}
            productName={product.name}
            individualPrice={pricePaise}
            unit={product.unit || 'kg'}
            category={product.category}
        />
      </div>
    </div>
  );
}
