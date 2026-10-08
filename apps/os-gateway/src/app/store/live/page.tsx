"use client";

import { useState, useRef, useEffect } from "react";
import {
  Play, Pause, ShoppingBag, Heart, MessageCircle,
  Users, Eye, Zap, RotateCcw, ChevronLeft, ChevronRight,
  Radio, Leaf, CheckCircle, Share2, Globe2
} from "lucide-react";
import Image from "next/image";
import { useCartStore } from "../../../lib/store";
import { getSupabase } from "../../../lib/supabase";

// ─── TYPES ───────────────────────────────────────────────────────────
interface LiveFeed {
  id: string;
  farmer: string;
  farmerFull: string;
  location: string;
  action: string;
  actionTelugu: string;
  crop: string;
  videoUrl: string;
  viewers: number;
  likes: number;
  isLive: boolean;
  harvestTime: string;
  certBadge: string;
}

interface Harvest3DItem {
  id: string;
  name: string;
  nameTelugu: string;
  pricePerKg: number;
  unit: string;
  imageUrl: string;
  category: string;
  harvestedAt: string;
  naturalProof: string;
  inStock: boolean;
}

// ─── MOCK DATA ────────────────────────────────────────────────────────
const LIVE_FEEDS: LiveFeed[] = [
  {
    id: "1",
    farmer: "Ramesh",
    farmerFull: "Ramesh Kumar Reddy",
    location: "Narpala, Anantapur",
    action: "Harvesting Gongura",
    actionTelugu: "గోంగూర కోస్తున్నారు",
    crop: "Gongura",
    videoUrl: "https://player.vimeo.com/external/494252666.sd.mp4?s=72ce10330364e0dd8a46b696fa2f1b40&profile_id=165",
    viewers: 38,
    likes: 142,
    isLive: true,
    harvestTime: "6:42 AM today",
    certBadge: "Zero Chemical — 3 Years"
  },
  {
    id: "2",
    farmer: "Ramesh",
    farmerFull: "Ramesh Kumar Reddy",
    location: "Narpala Farm — Plot B",
    action: "Packing Drumstick Bundles",
    actionTelugu: "మునగకాయలు కట్టుతున్నారు",
    crop: "Drumstick",
    videoUrl: "https://player.vimeo.com/external/494252666.sd.mp4?s=72ce10330364e0dd8a46b696fa2f1b40&profile_id=165",
    viewers: 21,
    likes: 89,
    isLive: false,
    harvestTime: "7:15 AM today",
    certBadge: "Moringa — Natural Protein"
  },
];

const HARVEST_3D: Harvest3DItem[] = [
  {
    id: "1", name: "Gongura (Red Sorrel)", nameTelugu: "గోంగూర",
    pricePerKg: 30, unit: "bunch",
    imageUrl: "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=400",
    category: "Leafy Vegetables",
    harvestedAt: "Today 6:42 AM",
    naturalProof: "Jeevamrutha spray logged — 3 days ago",
    inStock: true
  },
  {
    id: "2", name: "Drumstick (Munagakaya)", nameTelugu: "మునగకాయ",
    pricePerKg: 40, unit: "kg",
    imageUrl: "https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=400",
    category: "Vegetables",
    harvestedAt: "Today 7:15 AM",
    naturalProof: "Neem spray — last 5 days ago",
    inStock: true
  },
  {
    id: "3", name: "Tomato", nameTelugu: "టమాట",
    pricePerKg: 35, unit: "kg",
    imageUrl: "https://images.unsplash.com/photo-1546470427-e26264be0b11?w=400",
    category: "Vegetables",
    harvestedAt: "Yesterday 6:00 AM",
    naturalProof: "No sprays last 7 days — clean harvest",
    inStock: true
  },
  {
    id: "4", name: "Mirchi (Green Chilli)", nameTelugu: "మిరపకాయ",
    pricePerKg: 30, unit: "kg",
    imageUrl: "https://images.unsplash.com/photo-1601004890684-d8cbf643f5f2?w=400",
    category: "Vegetables",
    harvestedAt: "Today 6:30 AM",
    naturalProof: "Panchagavya — 4 days ago",
    inStock: true
  },
];

// ─── LIVE FEED CARD ───────────────────────────────────────────────────
function LiveFeedCard({ feed, onBuyNow }: { feed: LiveFeed; onBuyNow: (crop: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(true);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(feed.likes);

  const toggle = () => {
    if (!videoRef.current) return;
    if (playing) videoRef.current.pause();
    else videoRef.current.play();
    setPlaying(!playing);
  };

  const handleLike = () => {
    setLiked(!liked);
    setLikeCount(liked ? likeCount - 1 : likeCount + 1);
  };

  return (
    <div className="relative flex-shrink-0 w-[260px] sm:w-[300px] aspect-[9/16] rounded-3xl overflow-hidden snap-start bg-neutral-900 border border-white/5 group">
      <video
        ref={videoRef}
        src={feed.videoUrl}
        autoPlay loop muted playsInline
        className="w-full h-full object-cover"
        onClick={toggle}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent pointer-events-none" />

      <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-start">
        {feed.isLive ? (
          <div className="flex items-center gap-1.5 bg-red-500 px-2.5 py-1 rounded-lg shadow-[0_0_15px_rgba(239,68,68,0.5)]">
            <Radio size={10} className="text-white animate-pulse" />
            <span className="text-[10px] font-black text-white uppercase tracking-widest">LIVE</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/10">
            <Play size={10} className="text-white" fill="currentColor" />
            <span className="text-[10px] font-black text-white uppercase tracking-widest">Recorded</span>
          </div>
        )}
        <div className="flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/10">
          <Eye size={10} className="text-neutral-400" />
          <span className="text-[10px] font-bold text-white">{feed.viewers}</span>
        </div>
      </div>

      <div className="absolute right-4 bottom-32 flex flex-col gap-5">
        <button onClick={handleLike} className="flex flex-col items-center gap-1">
          <div className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${liked ? "bg-red-500 border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.5)]" : "bg-black/50 border-white/20 backdrop-blur-md"}`}>
            <Heart size={18} className={liked ? "text-white fill-white" : "text-white"} />
          </div>
          <span className="text-[9px] font-bold text-white/70">{likeCount}</span>
        </button>
        <button className="flex flex-col items-center gap-1" onClick={() => window.open(`https://wa.me/919000000000?text=Hi%20Jayeone!%20I%20saw%20${encodeURIComponent(feed.crop)}%20being%20harvested%20-%20can%20I%20order%20some%3F`, '_blank')}>
          <div className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center hover:bg-green-900/50 transition-colors">
            <MessageCircle size={18} className="text-white" />
          </div>
          <span className="text-[9px] font-bold text-white/70">Ask</span>
        </button>
        <button className="flex flex-col items-center gap-1" onClick={() => { if (navigator.share) { navigator.share({ title: `${feed.crop} - Jayeone Farm Live`, url: window.location.href }); } else { navigator.clipboard.writeText(window.location.href); } }}>
          <div className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center hover:bg-neutral-800 transition-colors">
            <Share2 size={18} className="text-white" />
          </div>
          <span className="text-[9px] font-bold text-white/70">Share</span>
        </button>
      </div>

      <div className="absolute bottom-0 left-0 right-0 p-4 space-y-3">
        <div className="flex items-center gap-2 bg-emerald-500/20 backdrop-blur-md border border-emerald-500/30 rounded-full px-3 py-1 w-fit">
          <Leaf size={10} className="text-emerald-400" />
          <span className="text-[9px] font-black text-emerald-400 uppercase tracking-widest">{feed.certBadge}</span>
        </div>

        <div>
          <p className="text-white font-black text-base leading-tight drop-shadow-lg">{feed.farmerFull}</p>
          <p className="text-white/80 text-xs mt-0.5 font-medium drop-shadow-md">{feed.actionTelugu}</p>
          <p className="text-neutral-300 text-[10px] mt-0.5 flex items-center gap-1">
            <span className="w-1 h-1 rounded-full bg-emerald-400 inline-block shadow-[0_0_5px_rgba(52,211,153,1)]" />
            {feed.location} · {feed.harvestTime}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 mt-2">
          <button
            onClick={toggle}
            className="flex items-center justify-center gap-1.5 py-2.5 bg-white/10 backdrop-blur-md rounded-xl text-[10px] font-bold text-white border border-white/10 hover:bg-white/20 transition-all"
          >
            {playing ? <Pause size={12} /> : <Play size={12} />}
            {playing ? "Pause" : "Play"}
          </button>
          <button
            onClick={() => onBuyNow(feed.crop)}
            className="flex items-center justify-center gap-1.5 py-2.5 bg-emerald-500 hover:bg-emerald-400 rounded-xl text-[10px] font-black text-black transition-all shadow-lg shadow-emerald-500/30 active:scale-95"
          >
            <ShoppingBag size={12} />
            Buy Batch
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── 3D HARVEST VIEWER ────────────────────────────────────────────────
function Harvest3DViewer({ item, onAddToCart }: { item: Harvest3DItem; onAddToCart: (item: Harvest3DItem) => void }) {
  const [rotation, setRotation] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [qty, setQty] = useState(0.5);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isDragging) return;
    const interval = setInterval(() => {
      setRotation(r => (r + 0.5) % 360);
    }, 30);
    return () => clearInterval(interval);
  }, [isDragging]);

  const handleDragStart = (clientX: number) => {
    setIsDragging(true);
    setStartX(clientX);
  };
  
  const handleDragMove = (clientX: number) => {
    if (!isDragging) return;
    const delta = clientX - startX;
    setRotation(r => r + delta * 0.5);
    setStartX(clientX);
  };

  const perspective = Math.cos((rotation * Math.PI) / 180);
  const scaleX = Math.abs(perspective);
  const brightness = 0.7 + 0.3 * Math.abs(perspective);

  return (
    <div className="bg-neutral-900 border border-white/[0.06] rounded-3xl overflow-hidden flex flex-col shadow-xl">
      <div
        ref={containerRef}
        className="relative aspect-square bg-gradient-to-b from-neutral-800 to-black cursor-ew-resize select-none overflow-hidden touch-none"
        onMouseDown={e => handleDragStart(e.clientX)}
        onMouseMove={e => handleDragMove(e.clientX)}
        onMouseUp={() => setIsDragging(false)}
        onMouseLeave={() => setIsDragging(false)}
        onTouchStart={e => handleDragStart(e.touches[0].clientX)}
        onTouchMove={e => handleDragMove(e.touches[0].clientX)}
        onTouchEnd={() => setIsDragging(false)}
      >
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/4 h-16 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />

        <div
          className="absolute inset-8 rounded-2xl overflow-hidden pointer-events-none"
          style={{
            transform: `scaleX(${Math.max(0.05, scaleX)})`,
            filter: `drop-shadow(0 20px 20px rgba(0,0,0,0.5)) brightness(${brightness})`,
          }}
        >
          <Image
            src={item.imageUrl}
            alt={item.name}
            fill
            className="object-cover rounded-xl border border-white/10"
            draggable={false}
          />
        </div>

        {!isDragging && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 pointer-events-none">
            <RotateCcw size={10} className="text-white/80 animate-spin" />
            <span className="text-[9px] font-black text-white/80 uppercase tracking-widest whitespace-nowrap">Drag to spin</span>
          </div>
        )}

        <div className="absolute top-3 right-3 px-2 py-0.5 bg-black/50 backdrop-blur-sm border border-emerald-500/30 rounded text-[9px] font-black text-emerald-400 uppercase shadow-lg select-none">
          3D Inspection
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div>
          <div className="flex justify-between items-start mb-1">
            <div>
              <p className="text-white font-black text-lg leading-tight">{item.name}</p>
              <p className="text-emerald-400 text-xs font-bold mt-0.5 tracking-wide">{item.nameTelugu}</p>
            </div>
            <div className="text-right">
              <p className="text-white font-black text-xl">₹{(item.pricePerKg / 100).toFixed(2)}</p>
              <p className="text-neutral-500 text-[10px] font-bold tracking-wider">PER {item.unit.toUpperCase()}</p>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2 bg-emerald-500/5 border border-emerald-500/15 rounded-xl px-3 py-2.5 shadow-inner">
          <CheckCircle size={14} className="text-emerald-500 mt-0.5 shrink-0" />
          <p className="text-[11px] text-emerald-400/90 font-medium leading-relaxed">{item.naturalProof}</p>
        </div>

        <p className="text-[10px] text-neutral-400 flex items-center gap-1 font-bold uppercase tracking-wider">
          <Zap size={10} className="text-amber-500" />
          Harvested: {item.harvestedAt}
        </p>

        <div className="flex items-center gap-3 pt-2">
          <div className="flex items-center justify-between bg-black/50 border border-white/10 rounded-xl p-1 flex-1">
            <button
              onClick={() => setQty(q => Math.max(0.25, q - 0.25))}
              className="text-white/60 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg p-2 font-black transition-colors"
            >−</button>
            <span className="text-white font-black text-sm px-2">
              {qty}{item.unit === "bunch" ? " bunch" : " kg"}
            </span>
            <button
              onClick={() => setQty(q => q + 0.25)}
              className="text-white/60 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg p-2 font-black transition-colors"
            >+</button>
          </div>
          <button
            onClick={() => onAddToCart({ ...item })}
            disabled={!item.inStock}
            className="flex items-center gap-2 px-6 py-4 bg-emerald-500 text-black font-black text-xs uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-40 active:scale-95"
          >
            <ShoppingBag size={14} />
            + CART
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── MAIN PAGE CONTROLLER ─────────────────────────────────────────────
export default function FarmLiveAndBuyPage() {
  const [activeTab, setActiveTab] = useState<"live" | "harvest">("live");
  const [cartVisible, setCartVisible] = useState(false);
  const [focusedCrop, setFocusedCrop] = useState<string | null>(null);
  const [harvest3D, setHarvest3D] = useState<Harvest3DItem[]>(HARVEST_3D);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchProducts() {
        try {
            const supabase = getSupabase();
            const { data } = await supabase.from('products').select('*').eq('is_active', true);
            if (data) {
                setHarvest3D(data.map(p => ({
                    id: p.id,
                    name: p.name,
                    nameTelugu: "తాజా పంట", // "Fresh harvest"
                    pricePerKg: p.price_per_unit,
                    unit: p.unit || 'kg',
                    imageUrl: p.image_url || 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=400',
                    category: p.category || 'Vegetables',
                    harvestedAt: "Today Morning",
                    naturalProof: "Verified Organic",
                    inStock: p.available_quantity > 0
                })));
            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }
    fetchProducts();
  }, []);

  // 🔧 FIX: Use the global Zustand cart store so the cart drawer opens correctly
  const { items: cartItems, addItem, getTotal, toggleCart } = useCartStore();
  const cartTotal = getTotal();

  const handleAddToCart = (item: Harvest3DItem) => {
    addItem({
      id: item.id,
      name: item.name,
      individualPrice: item.pricePerKg,
      teamPrice: item.pricePerKg,
      unit: item.unit,
    });
    setCartVisible(true);
    setTimeout(() => setCartVisible(false), 3000);
  };

  const handleBuyNow = (crop: string) => {
    setFocusedCrop(crop);
    setActiveTab("harvest");
  };

  return (
    <div className="min-h-screen bg-black font-sans pb-24" style={{ fontFamily: "'Noto Sans', sans-serif" }}>
      {/* Dynamic Header */}
      <div className="sticky top-0 z-40 bg-black/80 backdrop-blur-xl border-b border-white/10 pt-6 pb-4 px-6 md:px-12 flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
            <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
            </span>
            Live Connect
          </h1>
          <p className="text-neutral-500 text-xs mt-1 font-bold uppercase tracking-widest">See who grew your food.</p>
        </div>

        {cartItems.length > 0 && (
          <button
            onClick={toggleCart}
            className="hidden sm:flex items-center gap-2 px-5 py-2.5 bg-emerald-500 text-black rounded-full font-black text-sm shadow-[0_0_20px_rgba(16,185,129,0.3)] hover:scale-105 transition-transform"
          >
            <ShoppingBag size={16} />
            ₹{(cartTotal / 100).toFixed(2)}
            <span className="ml-2 w-5 h-5 bg-black text-white text-[10px] font-black rounded-full flex items-center justify-center">
              {cartItems.length}
            </span>
          </button>
        )}
      </div>

      <div className="p-6 md:p-12 max-w-6xl mx-auto space-y-6">
        
        {/* Tab Selection */}
        <div className="flex bg-neutral-900 border border-white/10 rounded-2xl p-1.5 gap-1.5 max-w-md mx-auto sm:mx-0">
          <button
            onClick={() => setActiveTab("live")}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${
              activeTab === "live"
                ? "bg-white text-black shadow-lg"
                : "text-neutral-500 hover:text-neutral-300"
            }`}
          >
            <Radio size={14} className={activeTab === "live" ? "text-red-500 animate-pulse" : ""} />
            Live Fields
          </button>
          <button
            onClick={() => setActiveTab("harvest")}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${
              activeTab === "harvest"
                ? "bg-white text-black shadow-lg"
                : "text-neutral-500 hover:text-neutral-300"
            }`}
          >
            <Zap size={14} className={activeTab === "harvest" ? "text-amber-500" : ""} />
            3D Harvest Room
          </button>
        </div>

        {/* Live Feeds View */}
        {activeTab === "live" && (
          <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex items-center gap-2 px-4 py-2 bg-red-500/10 border border-red-500/20 rounded-full w-fit">
              <Users size={14} className="text-red-400" />
              <span className="text-xs font-black text-red-400 uppercase tracking-widest">
                {LIVE_FEEDS.reduce((s, f) => s + f.viewers, 0)} users watching live harvests globally
              </span>
            </div>

            <div className="flex gap-4 overflow-x-auto pb-6 pt-2 scrollbar-hide snap-x snap-mandatory">
              {LIVE_FEEDS.map(feed => (
                <LiveFeedCard key={feed.id} feed={feed} onBuyNow={handleBuyNow} />
              ))}
              
              {/* Coming Soon card */}
              <div className="relative flex-shrink-0 w-[260px] sm:w-[300px] aspect-[9/16] rounded-3xl overflow-hidden snap-start bg-neutral-900 border border-white/5 flex flex-col items-center justify-center text-center p-6">
                  <Globe2 size={48} className="text-white/10 mb-4" />
                  <p className="text-white font-black text-sm">More farms are bringing their crops online...</p>
                  <p className="text-neutral-600 text-[10px] mt-2 font-bold uppercase tracking-widest">Check back in 2 hours</p>
              </div>
            </div>

            <div className="bg-gradient-to-r from-violet-600/20 to-indigo-600/20 border border-violet-500/30 rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-2xl">
              <div>
                <p className="text-white font-black text-lg">🏘️ Pre-order together with your building</p>
                <p className="text-neutral-400 text-sm mt-1 leading-relaxed max-w-xl">Group buying unlocks wholesale discounts. One combined shipment drops to your apartment lobby directly from the village.</p>
              </div>
              <button
                onClick={() => window.open('https://wa.me/919000000000?text=Hi%20Jayeone!%20I%20want%20to%20start%20a%20group%20order%20for%20my%20apartment.', '_blank')}
                className="px-6 py-4 bg-violet-600 border border-violet-500 text-white text-xs font-black uppercase tracking-widest rounded-xl hover:bg-violet-500 transition-all shrink-0 shadow-[0_0_20px_rgba(124,58,237,0.4)] whitespace-nowrap active:scale-95"
              >
                Start Apartment Pod
              </button>
            </div>
          </div>
        )}

        {/* 3D Harvest View */}
        {activeTab === "harvest" && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
            <div className="bg-neutral-900/50 border border-white/5 rounded-2xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <p className="text-neutral-400 text-sm flex items-center gap-2 font-medium">
                <Zap size={14} className="text-amber-500 animate-pulse" />
                Harvested fresh this morning. Inspect the crops in 3D.
                </p>
                {focusedCrop && (
                    <button
                        onClick={() => setFocusedCrop(null)}
                        className="text-white bg-white/10 hover:bg-white/20 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-colors flex items-center gap-2"
                    >
                        <ChevronLeft size={16} /> Show All Crops
                    </button>
                )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {loading ? (
                <div className="col-span-full text-center text-white/50 py-12">Loading fresh harvest...</div>
              ) : harvest3D
                .filter(item => !focusedCrop || item.name.toLowerCase().includes(focusedCrop.toLowerCase()))
                .map(item => (
                  <Harvest3DViewer key={item.id} item={item} onAddToCart={handleAddToCart} />
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Floating Mobile Cart */}
      {cartItems.length > 0 && (
         <div className="fixed sm:hidden bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black via-black/80 to-transparent z-50">
            <button
              onClick={toggleCart}
              className="w-full flex justify-between items-center px-6 py-4 bg-emerald-500 text-black rounded-2xl font-black text-sm shadow-[0_10px_30px_rgba(16,185,129,0.3)] active:scale-95 transition-transform"
            >
                <span className="flex items-center gap-2"><ShoppingBag size={18} /> View Cart ({cartItems.length})</span>
                <span>₹{(cartTotal / 100).toFixed(2)}</span>
            </button>
         </div>
      )}

      {/* Add to Cart Toast */}
      {cartVisible && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[100] px-6 py-4 bg-white/10 backdrop-blur-xl border border-white/20 text-white rounded-2xl shadow-2xl flex items-center gap-3 animate-in slide-in-from-top-4 duration-300">
          <div className="w-8 h-8 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center shrink-0">
              <CheckCircle size={16} fill="currentColor" className="text-black" />
          </div>
          <span className="font-black text-sm tracking-wide">Item added · Cart total: <span className="text-emerald-400">₹{(cartTotal / 100).toFixed(2)}</span></span>
        </div>
      )}
    </div>
  );
}


