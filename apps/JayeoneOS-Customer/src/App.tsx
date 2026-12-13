import { lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Leaf, 
  MapPin, 
  ShieldCheck, 
  Search, 
  ShoppingBag, 
  ChevronRight, 
  Clock, 
  Bell,
  Star,
  Info,
  AlertCircle
} from 'lucide-react';

import { ProductCard } from './components/ProductCard';
import { useCustomerApp } from './hooks/useCustomerApp';

// 🚀 Code-split: Lazy-load tabs and modals to reduce initial bundle size.
const OrdersTab = lazy(() => import('./components/OrdersTab').then(m => ({ default: m.OrdersTab })));
const VitalityTab = lazy(() => import('./components/VitalityTab').then(m => ({ default: m.VitalityTab })));
const CheckoutModal = lazy(() => import('./components/CheckoutModal').then(m => ({ default: m.CheckoutModal })));
const SuccessModal = lazy(() => import('./components/SuccessModal').then(m => ({ default: m.SuccessModal })));
const TrustPanel = lazy(() => import('./components/TrustPanel').then(m => ({ default: m.TrustPanel })));
const DisputeEntry = lazy(() => import('./components/DisputeEntry').then(m => ({ default: m.DisputeEntry })));
const DisputeModal = lazy(() => import('./components/DisputeModal').then(m => ({ default: m.DisputeModal })));

function App() {
  const {
    activeTab, setActiveTab,
    searchQuery, setSearchQuery,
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
    fetchOrderHistory,
    checkoutError
  } = useCustomerApp();

  return (
    <div className="min-h-screen pb-24 selection:bg-emerald-100 selection:text-emerald-900">
      
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-stone-100 px-6 py-4">
        <div className="max-w-2xl mx-auto flex justify-between items-center">
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest flex items-center gap-1.5">
              <ShieldCheck size={12} /> Jayeone Verified
            </span>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">Fresh Produce</h1>
              <span className="text-xs text-stone-400 font-medium px-2 py-0.5 bg-stone-100 rounded-full flex items-center gap-1">
                <MapPin size={10} /> Andhra Pradesh
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button className="p-2 text-stone-400 hover:text-stone-900 transition-colors relative">
              <Bell size={20} />
            </button>
            <div className="w-10 h-10 rounded-full bg-stone-100 border border-stone-200 overflow-hidden">
               <div className="w-full h-full bg-gradient-to-br from-emerald-100 to-stone-200 flex items-center justify-center text-emerald-800 font-bold">JD</div>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-2xl mx-auto px-6 pt-6 space-y-8">
       <Suspense fallback={<div className="flex items-center justify-center py-20 text-stone-400">Loading...</div>}>

        {activeTab === 'orders' && (
          <>
            <OrdersTab 
              orderHistory={orderHistory}
              isLoading={authLoading || ordersLoading}
              historyError={orderHistoryError}
              accountUnlinked={accountUnlinked}
              onTrack={(id) => window.open(`${GATEWAY}/track/${id}`, '_blank')}
              onBrowse={() => setActiveTab('market')}
              GATEWAY={GATEWAY}
              authToken={authToken}
              fetchOrderHistory={fetchOrderHistory}
            />
            {activeOrder && (
              <div className="space-y-4">
                {/* R346 Batch A (T4 trust pass, R345 D1-D5): the panel renders
                    only real order fields - no fabricated provenance strings,
                    no logistics-stage grade, no order time relabeled as
                    verification. Scan detail lives on the gateway tracking
                    page, linked from this tab and the market tab. */}
                <TrustPanel
                  orderId={activeOrder.id}
                  statusLabel={activeOrder.label}
                  placedAt={activeOrder.timestamp}
                />
                <DisputeEntry 
                  orderId={activeOrder.id || 'current'} 
                  onOpenDispute={(id) => setDisputeOrder({ id, farmerId: undefined })} 
                />
              </div>
            )}
          </>
        )}

        {activeTab === 'vitality' && <VitalityTab />}

        {activeTab === 'market' && (
        <>
        <AnimatePresence>
          {activeOrder && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="premium-card bg-emerald-900 text-white border-none relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 p-8 opacity-10 rotate-12 pointer-events-none">
                <Leaf size={120} />
              </div>
              
              <div className="relative z-10 space-y-4">
                <div className="flex justify-between items-start">
                  <div className="space-y-1">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300">Active Harvest</p>
                    <h2 className="text-lg font-bold text-white leading-tight">Order #{activeOrder.id?.slice(0,8).toUpperCase()}</h2>
                  </div>
                  <div className="flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/50" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/20" />
                  </div>
                </div>

                <div className="bg-white/10 rounded-2xl p-4 flex items-center gap-4 border border-white/5">
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-emerald-300">
                    <ShieldCheck size={28} />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-bold text-white">{activeOrder.label}</p>
                    <p className="text-[10px] text-emerald-300/70 font-medium">AI review complete</p>
                  </div>
                </div>

                <div className="flex justify-between items-center pt-2">
                  <div className="flex -space-x-2">
                    {[1, 2, 3].map(i => (
                      <div key={i} className="w-6 h-6 rounded-full border-2 border-emerald-900 bg-emerald-600 flex items-center justify-center text-[8px] font-bold">
                        {i === 1 ? '👨‍🌾' : i === 2 ? '🤖' : '📦'}
                      </div>
                    ))}
                  </div>
                  <button onClick={() => window.open(`${GATEWAY}/track/${activeOrder.id}`, '_blank')} className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1 text-emerald-300 hover:text-white transition-colors">
                    View Live Proof <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="relative group">
          <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 group-focus-within:text-emerald-600 transition-colors" />
          <input 
            type="text" 
            placeholder="Search healthy spinach, moringa..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-stone-100 rounded-2xl py-4 pl-12 pr-4 text-sm font-medium focus:outline-none focus:ring-4 focus:ring-emerald-500/5 focus:border-emerald-500 transition-all shadow-sm"
          />
        </div>

        <section className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-bold flex items-center gap-2">
              New Harvest Today
              <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold uppercase tracking-widest">Live</span>
            </h3>
            <button className="text-[10px] font-black uppercase tracking-widest text-stone-400 hover:text-stone-900 transition-colors">View All</button>
          </div>

          {/* R346 Batch A (A-group): explicit non-lab disclaimer over the
              product grid - scan scores are AI assessments. Telugu-first per
              the repo non-negotiable; wording submitted for owner/native
              Telugu review (AI does not certify vernacular adequacy). */}
          <p className="text-[10px] text-stone-400 leading-relaxed">
            స్కాన్ స్కోర్లు AI మూల్యాంకనాలు — ప్రయోగశాల పరీక్షలు కావు · Scan scores are AI assessments, not laboratory tests.
          </p>

          <div className="grid grid-cols-2 gap-4">
            {loading ? (
              [1, 2, 3, 4].map(i => (
                <div key={i} className="premium-card space-y-4">
                  <div className="aspect-square rounded-2xl skeleton" />
                  <div className="space-y-2">
                    <div className="h-4 w-3/4 skeleton rounded-md" />
                    <div className="h-3 w-1/2 skeleton rounded-md opacity-50" />
                  </div>
                </div>
              ))
            ) : error ? (
              <div className="col-span-2 py-12 px-6 text-center bg-red-50 rounded-[2rem] border border-red-100 space-y-4">
                <AlertCircle className="mx-auto text-red-500" size={32} />
                <p className="text-sm font-bold text-red-900">Market Connection Lost</p>
                <button onClick={() => fetchProducts()} className="px-6 py-2 bg-white text-red-600 rounded-xl text-[10px] font-black uppercase tracking-widest border border-red-200 shadow-sm">Retry</button>
              </div>
            ) : newHarvest.length === 0 ? (
              <div className="col-span-2 py-20 text-center space-y-4 bg-stone-50 rounded-[2rem] border border-stone-100">
                {searchQuery ? (
                  <>
                    <Search className="mx-auto text-stone-300 mb-2" size={32} />
                    <p className="text-sm font-bold text-stone-600">No produce found matching "{searchQuery}"</p>
                    <p className="text-[10px] text-stone-400">Try searching for something else like "spinach" or "tomatoes"</p>
                  </>
                ) : (
                  <p className="text-sm font-bold text-stone-400">The Harvest is Coming</p>
                )}
              </div>
            ) : (
              <>
                {newHarvest.every(item => item.isOutOfStock) && (
                  <div className="col-span-2 py-8 text-center space-y-2 bg-stone-50 rounded-2xl border border-stone-100">
                    <ShoppingBag className="mx-auto text-stone-300 mb-2" size={24} />
                    <p className="text-sm font-bold text-stone-600">Everything is Sold Out!</p>
                    <p className="text-[10px] text-stone-400">Our harvest was fully claimed today. Check back tomorrow morning.</p>
                  </div>
                )}
                {newHarvest.map((item, idx) => (
                  <ProductCard key={item.id} item={item} idx={idx} onAddToCart={addToCart} />
                ))}
              </>
            )}
          </div>
        </section>
        </>
        )}

        <div className="bg-stone-100 rounded-[2rem] p-8 text-center space-y-4 border border-stone-200/50">
          <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto shadow-sm">
            <ShieldCheck className="text-emerald-600" size={24} />
          </div>
          <h3 className="text-lg">The Jayeone Promise</h3>
          <p className="text-stone-500 text-sm leading-relaxed max-w-sm mx-auto">AI-scanned natural farming produce directly from sovereign farms.</p>
        </div>

       </Suspense>
      </main>

      <CheckoutModal 
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
        checkoutData={checkoutData}
        setCheckoutData={setCheckoutData}
        isCheckingOut={isCheckingOut}
        onCheckout={handleCheckout}
        checkoutError={checkoutError}
        total={calculateTotal()}
      />

      <SuccessModal 
        orderId={orderSuccess}
        onClose={() => setOrderSuccess(null)}
      />

      {disputeOrder && (
        <DisputeModal
          orderId={disputeOrder.id}
          farmerId={disputeOrder.farmerId ?? ''}
          gatewayUrl={GATEWAY}
          authToken={authToken ?? undefined}
          onClose={() => setDisputeOrder(null)}
        />
      )}

      <div className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-xl border-t border-stone-100 px-6 py-4 z-50">
        <div className="max-w-2xl mx-auto flex justify-between items-center">
          <button onClick={() => setActiveTab('market')} className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'market' ? 'text-emerald-600 scale-110' : 'text-stone-400 opacity-60'}`}>
            <ShoppingBag size={22} />
            <span className="text-[10px] font-bold uppercase tracking-widest">Market</span>
          </button>
          <button onClick={() => setActiveTab('orders')} className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'orders' ? 'text-emerald-600 scale-110' : 'text-stone-400 opacity-60'}`}>
            <Clock size={22} />
            <span className="text-[10px] font-bold uppercase tracking-widest">Orders</span>
          </button>
          <button onClick={() => setActiveTab('vitality')} className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'vitality' ? 'text-emerald-600 scale-110' : 'text-stone-400 opacity-60'}`}>
            <Star size={22} />
            <span className="text-[10px] font-black uppercase tracking-widest">Vitality</span>
          </button>
          <button onClick={() => activeOrder?.id && window.open(`${GATEWAY}/track/${activeOrder.id}`, '_blank')} className={`flex flex-col items-center gap-1 transition-opacity ${activeOrder?.id ? 'text-emerald-600 opacity-100' : 'text-stone-400 opacity-60'}`}>
            <Info size={22} />
            <span className="text-[10px] font-bold uppercase tracking-widest">Trace</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {cart.length > 0 && (
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 100, opacity: 0 }} className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-full max-w-sm px-6">
            <button className="w-full bg-emerald-600 text-white rounded-2xl py-4 px-6 flex justify-between items-center shadow-xl shadow-emerald-900/20 font-bold hover:bg-emerald-500 active:scale-95 transition-all" onClick={() => setShowCheckout(true)}>
              <span>View My Basket ({cart.reduce((acc, curr) => acc + curr.qty, 0)})</span>
              <span>₹{(calculateTotal() / 100).toFixed(2)}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
