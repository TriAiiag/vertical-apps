"use client";

import { useState, useRef, useEffect } from "react";
import {
  Play, Pause, ShoppingBag, Heart, MessageCircle,
  Users, Eye, Zap, RotateCcw, ChevronLeft, ChevronRight,
  Radio, Leaf, CheckCircle, Share2
} from "lucide-react";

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
  // 36 frames simulated via CSS rotation + real image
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
    farmer: "Master",
    farmerFull: "Master Farmer",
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
    farmer: "Master",
    farmerFull: "Master Farmer",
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
      {/* Video */}
      <video
        ref={videoRef}
        src={feed.videoUrl}
        autoPlay loop muted playsInline
        className="w-full h-full object-cover"
        onClick={toggle}
      />

      {/* Dark gradient */}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent pointer-events-none" />

      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-start">
        {feed.isLive ? (
          <div className="flex items-center gap-1.5 bg-red-500 px-2.5 py-1 rounded-lg">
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

      {/* Right side actions */}
      <div className="absolute right-4 bottom-32 flex flex-col gap-5">
        <button onClick={handleLike} className="flex flex-col items-center gap-1">
          <div className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${liked ? "bg-red-500 border-red-500" : "bg-black/50 border-white/20 backdrop-blur-md"}`}>
            <Heart size={18} className={liked ? "text-white fill-white" : "text-white"} />
          </div>
          <span className="text-[9px] font-bold text-white/70">{likeCount}</span>
        </button>
        <button className="flex flex-col items-center gap-1">
          <div className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center">
            <MessageCircle size={18} className="text-white" />
          </div>
          <span className="text-[9px] font-bold text-white/70">Ask</span>
        </button>
        <button className="flex flex-col items-center gap-1">
          <div className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center">
            <Share2 size={18} className="text-white" />
          </div>
          <span className="text-[9px] font-bold text-white/70">Share</span>
        </button>
      </div>

      {/* Bottom info */}
      <div className="absolute bottom-0 left-0 right-0 p-4 space-y-3">
        {/* Natural cert */}
        <div className="flex items-center gap-2 bg-emerald-500/20 backdrop-blur-md border border-emerald-500/30 rounded-full px-3 py-1 w-fit">
          <Leaf size={10} className="text-emerald-400" />
          <span className="text-[9px] font-black text-emerald-400 uppercase tracking-widest">{feed.certBadge}</span>
        </div>

        {/* Farmer + action */}
        <div>
          <p className="text-white font-black text-base leading-tight">{feed.farmerFull}</p>
          <p className="text-white/70 text-xs mt-0.5">{feed.actionTelugu}</p>
          <p className="text-neutral-400 text-[10px] mt-0.5 flex items-center gap-1">
            <span className="w-1 h-1 rounded-full bg-emerald-400 inline-block" />
            {feed.location} · {feed.harvestTime}
          </p>
        </div>

        {/* CTA */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={toggle}
            className="flex items-center justify-center gap-1.5 py-2.5 bg-white/10 backdrop-blur-md rounded-xl text-[10px] font-bold text-white border border-white/10 hover:bg-white/20 transition-all"
          >
            {playing ? <Pause size={12} /> : <Play size={12} />}
            {playing ? "Pause" : "Play"}
          </button>
          <button
            onClick={() => onBuyNow(feed.crop)}
            className="flex items-center justify-center gap-1.5 py-2.5 bg-emerald-500 rounded-xl text-[10px] font-black text-black hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/30"
          >
            <ShoppingBag size={12} />
            Order Now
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

  // Auto-rotate slowly when not dragging
  useEffect(() => {
    if (isDragging) return;
    const interval = setInterval(() => {
      setRotation(r => (r + 0.5) % 360);
    }, 30);
    return () => clearInterval(interval);
  }, [isDragging]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setStartX(e.clientX);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const delta = e.clientX - startX;
    setRotation(r => r + delta * 0.5);
    setStartX(e.clientX);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsDragging(true);
    setStartX(e.touches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging) return;
    const delta = e.touches[0].clientX - startX;
    setRotation(r => r + delta * 0.5);
    setStartX(e.touches[0].clientX);
  };

  // simulate 3D with perspective transform on the image
  const perspective = Math.cos((rotation * Math.PI) / 180);
  const scaleX = Math.abs(perspective);
  const brightness = 0.7 + 0.3 * Math.abs(perspective);

  return (
    <div className="bg-white/[0.02] border border-white/[0.06] rounded-3xl overflow-hidden flex flex-col">
      {/* 3D Stage */}
      <div
        ref={containerRef}
        className="relative aspect-square bg-gradient-to-b from-neutral-900 to-black cursor-ew-resize select-none overflow-hidden touch-none"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={() => setIsDragging(false)}
        onMouseLeave={() => setIsDragging(false)}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={() => setIsDragging(false)}
      >
        {/* Ambient glow floor */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/4 h-16 rounded-full bg-emerald-500/10 blur-2xl pointer-events-none" />

        {/* The rotating image */}
        <div
          className="absolute inset-8 rounded-2xl overflow-hidden transition-none"
          style={{
            transform: `scaleX(${Math.max(0.05, scaleX)})`,
            filter: `brightness(${brightness})`,
          }}
        >
          <img
            src={item.imageUrl}
            alt={item.name}
            className="w-full h-full object-cover"
            draggable={false}
          />
        </div>

        {/* Reflection */}
        <div
          className="absolute bottom-0 left-8 right-8 h-12 overflow-hidden opacity-20 pointer-events-none"
          style={{ transform: `scaleX(${Math.max(0.05, scaleX)})` }}
        >
          <img
            src={item.imageUrl}
            alt=""
            className="w-full object-cover scale-y-[-1] blur-sm"
            draggable={false}
          />
        </div>

        {/* Drag hint */}
        {!isDragging && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-3 py-1 rounded-full border border-white/10">
            <RotateCcw size={10} className="text-white/60" />
            <span className="text-[9px] font-bold text-white/60 uppercase tracking-widest">Drag to Spin</span>
          </div>
        )}

        {/* AI 3D badge */}
        <div className="absolute top-3 right-3 px-2 py-0.5 bg-emerald-500/20 border border-emerald-500/30 rounded text-[8px] font-black text-emerald-400 uppercase">
          3D View
        </div>
      </div>

      {/* Info */}
      <div className="p-4 space-y-3">
        <div>
          <div className="flex justify-between items-start">
            <div>
              <p className="text-white font-black text-base leading-tight">{item.name}</p>
              <p className="text-emerald-400 text-xs font-bold mt-0.5">{item.nameTelugu}</p>
            </div>
            <div className="text-right">
              <p className="text-white font-black text-lg">₹{item.pricePerKg}</p>
              <p className="text-neutral-500 text-[10px]">per {item.unit}</p>
            </div>
          </div>
        </div>

        {/* Natural proof */}
        <div className="flex items-start gap-2 bg-emerald-500/5 border border-emerald-500/15 rounded-xl px-3 py-2">
          <CheckCircle size={12} className="text-emerald-500 mt-0.5 shrink-0" />
          <p className="text-[10px] text-emerald-400/80">{item.naturalProof}</p>
        </div>

        {/* Harvest time */}
        <p className="text-[10px] text-neutral-600 flex items-center gap-1">
          <Zap size={10} className="text-amber-500" />
          Harvested: {item.harvestedAt}
        </p>

        {/* Quantity + Add to cart */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-3 py-2 flex-1">
            <button
              onClick={() => setQty(q => Math.max(0.25, q - 0.25))}
              className="text-white/60 hover:text-white font-black text-lg w-6 h-6 flex items-center justify-center"
            >−</button>
            <span className="text-white font-black text-sm flex-1 text-center">
              {qty}{item.unit === "bunch" ? " bunch" : " kg"}
            </span>
            <button
              onClick={() => setQty(q => q + 0.25)}
              className="text-white/60 hover:text-white font-black text-lg w-6 h-6 flex items-center justify-center"
            >+</button>
          </div>
          <button
            onClick={() => onAddToCart({ ...item })}
            disabled={!item.inStock}
            className="flex items-center gap-2 px-4 py-3 bg-emerald-500 text-black font-black text-[11px] uppercase tracking-widest rounded-xl hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-40"
          >
            <ShoppingBag size={14} />
            ₹{(item.pricePerKg * qty).toFixed(0)}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────
export function FarmLiveAndBuy() {
  const [activeTab, setActiveTab] = useState<"live" | "harvest">("live");
  const [cartItems, setCartItems] = useState<{ item: Harvest3DItem; qty: number }[]>([]);
  const [cartVisible, setCartVisible] = useState(false);
  const [focusedCrop, setFocusedCrop] = useState<string | null>(null);
  const feedScrollRef = useRef<HTMLDivElement>(null);

  const handleAddToCart = (item: Harvest3DItem) => {
    setCartItems(prev => {
      const exists = prev.find(c => c.item.id === item.id);
      if (exists) return prev.map(c => c.item.id === item.id ? { ...c, qty: c.qty + 0.5 } : c);
      return [...prev, { item, qty: 0.5 }];
    });
    setCartVisible(true);
    setTimeout(() => setCartVisible(false), 3000);
  };

  const handleBuyNow = (crop: string) => {
    setFocusedCrop(crop);
    setActiveTab("harvest");
  };

  const cartTotal = cartItems.reduce((sum, c) => sum + c.item.pricePerKg * c.qty, 0);

  return (
    <div className="w-full space-y-5 relative">

      {/* ── HEADER ── */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            Field Explorer — Live
          </h2>
          <p className="text-neutral-500 text-xs mt-0.5">Narpala, Anantapur · Natural farming since Day One</p>
        </div>

        {/* Cart bubble */}
        {cartItems.length > 0 && (
          <button className="relative flex items-center gap-2 px-4 py-2 bg-emerald-500 text-black rounded-2xl font-black text-sm shadow-lg shadow-emerald-500/30">
            <ShoppingBag size={16} />
            ₹{cartTotal.toFixed(0)}
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center">
              {cartItems.length}
            </span>
          </button>
        )}
      </div>

      {/* ── TAB SWITCHER ── */}
      <div className="flex bg-white/[0.03] border border-white/[0.06] rounded-2xl p-1 gap-1">
        <button
          onClick={() => setActiveTab("live")}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${
            activeTab === "live"
              ? "bg-red-500 text-white shadow-lg shadow-red-500/20"
              : "text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <Radio size={12} className={activeTab === "live" ? "animate-pulse" : ""} />
          Live From Farm
        </button>
        <button
          onClick={() => setActiveTab("harvest")}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${
            activeTab === "harvest"
              ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20"
              : "text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <Zap size={12} />
          Today's Harvest 3D
        </button>
      </div>

      {/* ── LIVE FEEDS ── */}
      {activeTab === "live" && (
        <div className="space-y-4">
          {/* Active viewer count */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-red-500/10 border border-red-500/20 rounded-full w-fit">
            <Users size={12} className="text-red-400" />
            <span className="text-[10px] font-black text-red-400 uppercase tracking-widest">
              {LIVE_FEEDS.reduce((s, f) => s + f.viewers, 0)} watching this farm right now
            </span>
          </div>

          {/* Horizontal scroll feed */}
          <div
            ref={feedScrollRef}
            className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide snap-x snap-mandatory -mx-1 px-1"
          >
            {LIVE_FEEDS.map(feed => (
              <LiveFeedCard key={feed.id} feed={feed} onBuyNow={handleBuyNow} />
            ))}
          </div>

          {/* Group buying teaser */}
          <div className="bg-gradient-to-r from-purple-500/10 to-blue-500/10 border border-purple-500/20 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <p className="text-white font-black text-sm">🏘️ Invite your neighbours</p>
              <p className="text-neutral-400 text-xs mt-0.5">Order together → get group discount. One delivery drop to your building.</p>
            </div>
            <button className="px-4 py-2 bg-purple-500/20 border border-purple-500/30 text-purple-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-purple-500/30 transition-all shrink-0 ml-3">
              Start Pod
            </button>
          </div>
        </div>
      )}

      {/* ── 3D HARVEST VIEWER ── */}
      {activeTab === "harvest" && (
        <div className="space-y-4">
          <p className="text-neutral-500 text-xs flex items-center gap-2">
            <Zap size={12} className="text-amber-500" />
            Harvested fresh this morning · Drag any vegetable to spin it 360°
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {HARVEST_3D
              .filter(item => !focusedCrop || item.name.toLowerCase().includes(focusedCrop.toLowerCase()))
              .map(item => (
                <Harvest3DViewer key={item.id} item={item} onAddToCart={handleAddToCart} />
              ))}
          </div>

          {focusedCrop && (
            <button
              onClick={() => setFocusedCrop(null)}
              className="text-neutral-500 text-xs underline"
            >
              ← Show all harvests
            </button>
          )}
        </div>
      )}

      {/* ── CART TOAST ── */}
      {cartVisible && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 bg-emerald-500 text-black rounded-2xl shadow-2xl shadow-emerald-500/30 flex items-center gap-3 animate-in slide-in-from-bottom-4 duration-300">
          <CheckCircle size={18} fill="currentColor" />
          <span className="font-black text-sm">Added to cart · ₹{cartTotal.toFixed(0)} total</span>
        </div>
      )}
    </div>
  );
}
