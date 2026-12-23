"use client"

import { X, Minus, Plus, ShoppingBag, Loader2, CheckCircle2, MapPin, Phone, User, Sparkles, QrCode, ArrowRight, Star } from "lucide-react";
import { useCartStore, CartItem } from "../../lib/store";
import { useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { MIN_ORDER_AMOUNT } from "../../lib/feature-flags";
import Link from "next/link";
import { SavedAddressSelector, saveAddress } from "./saved-address-selector";
import { FloatingMic } from "./floating-mic";
import { useVoiceCommand } from "./use-voice-command";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useTranslation } from "@/lib/i18n";
import { formatMeasureQuantity } from "@jayeone/shared-logic";

const getSupabase = () => getSupabaseBrowserClient();

type CheckoutStep = "cart" | "details" | "done";

export function CartDrawer() {
    const { t } = useTranslation();
    const { isOpen, items, toggleCart, updateQuantity, removeItem, getTotal, clearCart } = useCartStore();
    const [isCheckingOut, setIsCheckingOut] = useState(false);
    const isOnline = useOnlineStatus();
    const [step, setStep] = useState<CheckoutStep>("cart");
    const [orderNumber, setOrderNumber] = useState("");
    // N-2 (r225f): the server's verified total, rendered on the done step —
    // the drawer's own arithmetic is display-only until this lands.
    const [verifiedTotal, setVerifiedTotal] = useState<number | null>(null);
    const [savedAccount, setSavedAccount] = useState(false);
    const [otpSendFailed, setOtpSendFailed] = useState(false); // 🔧 Progressive registration state

    // Customer details form
    const [customerName, setCustomerName] = useState("");
    const [customerPhone, setCustomerPhone] = useState("");
    const [customerAddress, setCustomerAddress] = useState("");
    const [saveNewAddress, setSaveNewAddress] = useState(false);
    const [formError, setFormError] = useState("");
    const [farmerTip, setFarmerTip] = useState(0); // 🛡️ WAVE 4: Farmer Tipping

    // Coupon State
    const [couponCode, setCouponCode] = useState("");
    const [appliedCoupon, setAppliedCoupon] = useState<{code: string, discount: number, id: string} | null>(null);
    const [couponError, setCouponError] = useState("");
    const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);

    // Neighborhood Clustering State (CEO Request)
    const [matchedCluster, setMatchedCluster] = useState<{ id: string; name: string, members?: number } | null>(null);

    // 🎙️ M-3 (issue #44): Telugu voice confirm — FloatingMic + parse route.
    // Returns the model's Telugu `spoken` line for the status strip below the
    // drawer header; validation failures surface through the existing
    // formError UI so there is ONE source of truth for checkout validation.
    const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
    const [voiceBusy, setVoiceBusy] = useState(false);

    const checkNeighborhoodCluster = async (address: string) => {
        if (address.length < 5) return;

        try {
            const { data: clusters } = await getSupabase()
                .from('neighborhood_clusters')
                .select('*');

            if (clusters) {
                // Fuzzy matching: check if any cluster keywords exist in the address
                const match = clusters.find(cluster =>
                    cluster.fuzzy_name_match?.some((keyword: string) =>
                        address.toLowerCase().includes(keyword.toLowerCase())
                    )
                );

                if (match) {
                    // Check if pod has the required threshold of 3+ members
                    const { count } = await getSupabase()
                       .from('customers')
                       .select('*', { count: 'exact', head: true })
                       .eq('status', 'active')
                       .ilike('area', `%${match.name}%`);

                    const podMembers = count || 0;
                    // M1-b (r225f): matchedCluster rides the checkout payload
                    // for cluster attribution only — it no longer drives any
                    // price tier or banner in this drawer.
                    setMatchedCluster({ id: match.id, name: match.name, members: podMembers });
                } else {
                    setMatchedCluster(null);
                }
            }
        } catch (e) {
            console.error("Clustering check failed:", e);
        }
    };

    const handleProceedToDetails = () => {
        if (getTotal() < MIN_ORDER_AMOUNT) {
            return;
        }
        setStep("details");
    };

    const handleApplyCoupon = async () => {
        if (!couponCode) return;
        setIsApplyingCoupon(true);
        setCouponError("");
        try {
            const res = await fetch("/api/discount/validate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code: couponCode, orderTotal: getTotal() })
            });
            const data = await res.json();
            if (res.ok && data && data.is_valid) {
                setAppliedCoupon({
                    code: couponCode.toUpperCase(),
                    discount: data.discount_amount,
                    id: couponCode.toUpperCase()
                });
                setCouponCode("");
            } else {
                setCouponError(data.error || "Invalid coupon");
            }
        } catch (e) {
            setCouponError("Failed to apply coupon");
        } finally {
            setIsApplyingCoupon(false);
        }
    };

    // Returns false on validation/order failure, true on success — so the
    // voice path can stay silent and let formError speak (single source of
    // truth, no duplicated validation to drift).
    const handlePlaceOrder = async (): Promise<boolean> => {
        if (isCheckingOut) return false; // prevent double-submit
        // M-5 T2 (issue #51): money mutations are unreachable offline — the
        // SW never caches /api/orders/checkout, so the fetch would just hang
        // or fail opaquely; fail fast with an honest message instead. This
        // guard + disabled={isOnline ? ... : true} below are the two halves
        // of the split-brain tripwire.
        if (!isOnline) { setFormError("మీరు ఆఫ్‌లైన్‌లో ఉన్నారు - ఆర్డర్ చేయడానికి ఇంటర్నెట్‌కు కనెక్ట్ అవ్వండి. / You are offline - connect to internet."); return false; }
        // Validate form
        setFormError("");
        if (!customerName.trim()) { setFormError("దయచేసి మీ పేరు నమోదు చేయండి (Please enter your name)"); return false; }
        if (customerPhone.replace(/\D/g, '').length < 10) { setFormError("దయచేసి సరైన 10 అంకెల ఫోన్ నంబర్ నమోదు చేయండి (Please enter a valid phone number)"); return false; }
        if (!customerAddress.trim()) { setFormError("దయచేసి డెలివరీ చిరునామా నమోదు చేయండి (Please enter your delivery address)"); return false; }

        setIsCheckingOut(true);

        try {
            // H-1b-2 (N-1, r225f): the idempotency key is CART-SESSION-STABLE,
            // not per-attempt. A 2G user whose response is lost and who taps
            // "Place Order" again (or reloads and retries) must land on the
            // server's existing dedup cache (Redis SETNX + 24h DB cache + RPC
            // replay) — minting a fresh key per tap created duplicate COD
            // orders and double stock burn. The key regenerates only when the
            // cart contents or phone change (R2 fingerprint) and clears on
            // confirmed success.
            const attemptFingerprint = [
                customerPhone.replace(/\D/g, ''),
                ...items.map((i: CartItem) => `${i.id}:${i.quantity}:${i.individualPrice}`)
            ].join('|');
            const { checkoutAttemptId, checkoutAttemptFingerprint, setCheckoutAttempt } = useCartStore.getState();
            let idempotencyKey = checkoutAttemptId;
            if (!idempotencyKey || checkoutAttemptFingerprint !== attemptFingerprint) {
                idempotencyKey = crypto.randomUUID();
                setCheckoutAttempt(idempotencyKey, attemptFingerprint);
            }
            const response = await fetch("/api/orders/checkout", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Idempotency-Key": idempotencyKey
                },
                body: JSON.stringify({
                    customerName: customerName.trim(),
                    customerPhone: customerPhone.trim(),
                    customerAddress: customerAddress.trim(),
                    // r225 (L2 persona suite, issue #103): map to the wire
                    // contract EXACTLY. The stored CartItem (and the addItem
                    // spread) carry `unit` and `category` for UI-side logic
                    // (stepper step, "per kg" labels, default quantity), but
                    // checkoutItemSchema is .strict() — posting them whole
                    // 400s with `Unrecognized keys: "unit", "category"` on
                    // EVERY guest COD order. Found by the first real browser
                    // journey through the full checkout (P2); the smoke tier
                    // stops at add-to-cart and never saw it. The server's
                    // strictness stays: a public API should reject what it
                    // does not define, so the client sends the minimal shape.
                    items: items.map((i: CartItem) => ({
                        id: i.id,
                        name: i.name,
                        quantity: i.quantity,
                        individualPrice: i.individualPrice,
                        ...(i.teamPrice !== undefined ? { teamPrice: i.teamPrice } : {}),
                    })),
                    totalAmount: getTotal() - (appliedCoupon?.discount || 0),
                    matchedCluster,
                    farmerTip,
                    couponCode: appliedCoupon?.code,
                    // r128 (C1 fix): the storefront's documented flow is
                    // "Pay on Harvest" — send the COD rail explicitly so the
                    // order lands COD_PENDING instead of an orphan
                    // RAZORPAY/PENDING gateway order it can never complete.
                    paymentMethod: 'COD'
                })
            });

            const result = await response.json();

            if (!result.success) {
                console.error("Order save failed:", result.error);
                setFormError(result.error || "ఆర్డర్ చేయడంలో సమస్య ఎదురైంది. దయచేసి మళ్లీ ప్రయత్నించండి. (Unable to place order. Please try again.)");
                setIsCheckingOut(false);
                return false;
            }

            if (saveNewAddress) {
                saveAddress(customerName.trim(), customerPhone.trim(), customerAddress.trim(), true);
            }

            if (result.orderId) {
                setIsCheckingOut(false);
                setVerifiedTotal(typeof result.verifiedTotal === "number" ? result.verifiedTotal : null);
                setOrderNumber(result.orderId);
                setStep("done");
                clearCart();
                // H-1b-2: the attempt identity dies with the confirmed order;
                // the next cart session mints a fresh key.
                useCartStore.getState().setCheckoutAttempt(null, null);
                return true;
            } else {
                // H-1b (r225f): no fabricated JF- numbers, no cart wipe on an
                // unconfirmed order — the basket survives so a retry doesn't
                // rebuild it from scratch, and the customer is told to check
                // order history before trying again (a lost response may
                // still have persisted server-side; the stable idempotency
                // key above makes that retry safe).
                setFormError("Order not confirmed — check order history before retrying. (ఆర్డర్ నిర్ధారణ కాలేదు — మళ్లీ ప్రయత్నించే ముందు ఆర్డర్ చరిత్ర తనిఖీ చేయండి.)");
                setIsCheckingOut(false);
                return false;
            }

        } catch (e) {
            console.error("Network error placing order:", e);
            setFormError("నెట్‌వర్క్ సమస్య. దయచేసి మీ ఇంటర్నెట్ తనిఖీ చేసి మళ్లీ ప్రయత్నించండి. (Connection error. Please try again.)");
            setIsCheckingOut(false);
            return false;
        }
    };

    // 🎙️ M-3 (issue #44): voice "confirm order" — cart step advances to
    // delivery details (₹100 minimum enforced first), details step places
    // the order via the SAME handlePlaceOrder path as the button.
    const handleVoiceTranscript = async (transcript: string) => {
        if (voiceBusy || isCheckingOut) return;
        setVoiceBusy(true);
        setVoiceStatus("…");
        try {
            const res = await fetch("/api/store/voice-command", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ transcript, catalog: [] }),
            });
            const data = await res.json();
            if (!res.ok || !data?.success || !data?.result) {
                setVoiceStatus(data?.error || "Please try again.");
                return;
            }
            const parsed = data.result;
            if (parsed.action === "confirm_order") {
                if (step === "cart") {
                    if (getTotal() < MIN_ORDER_AMOUNT) {
                        // Retarget resolution: keep the i18n t() call (e14a533) but
                        // feed it main's Phase 0a unit contract — MIN_ORDER_AMOUNT and
                        // getTotal() are integer paise; displays take rupees (/100).
                        setVoiceStatus(t("cart.min_order_voice", { amount: MIN_ORDER_AMOUNT / 100 }));
                        return;
                    }
                    handleProceedToDetails();
                    setVoiceStatus(parsed.spoken || "Opening delivery details.");
                } else if (step === "details") {
                    const ok = await handlePlaceOrder();
                    // On failure the existing formError banner speaks; keep the
                    // spoken line only on the success path.
                    setVoiceStatus(ok ? (parsed.spoken || "Placing your order.") : null);
                } else {
                    setVoiceStatus(parsed.spoken || null);
                }
            } else {
                setVoiceStatus(parsed.spoken || "Say “confirm order” to place your order.");
            }
        } catch {
            setVoiceStatus("Voice failed — please try again.");
        } finally {
            setVoiceBusy(false);
        }
    };

    const { isRecording: micRecording, startListening, stopListening, voiceError: micError } = useVoiceCommand({
        language: "Telugu",
        onTranscript: (t) => { void handleVoiceTranscript(t); },
    });

    const handleClose = () => {
        setStep("cart");
        setOrderNumber("");
        setCustomerName("");
        setCustomerPhone("");
        setCustomerAddress("");
        setFormError("");
        toggleCart();
    };

    return (
        <>
            {isOpen && (
                <div
                    className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 transition-opacity"
                    onClick={handleClose}
                />
            )}

            {/* Sliding Drawer Panel */}
            <div className={`fixed top-0 right-0 h-full w-full sm:w-[500px] bg-neutral-950/95 backdrop-blur-3xl shadow-2xl z-50 transform transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] flex flex-col border-l border-white/10 ${isOpen ? "translate-x-0" : "translate-x-full"}`}>

                <div className="flex justify-between items-center p-6 border-b border-white/10">
                    <h2 className="text-xl font-semibold tracking-tight flex items-center gap-3 text-white">
                        <ShoppingBag className="text-emerald-500" size={20} />
                        {step === "cart" && "షాపింగ్ కార్ట్ / Shopping Cart"}
                        {step === "details" && "డెలివరీ వివరాలు / Delivery Details"}
                        {step === "done" && "ఆర్డర్ నిర్ధారించబడింది / Order Confirmed"}
                    </h2>
                    <div className="flex items-center gap-2">
                        {step !== "done" && (
                            <FloatingMic
                                onPress={() => (micRecording ? stopListening() : startListening())}
                                isRecording={micRecording}
                            />
                        )}
                        <button
                            onClick={handleClose}
                            aria-label="Close cart"
                            className="p-2 rounded-full hover:bg-white/10 transition-colors group"
                        >
                            <X size={20} className="text-neutral-400 group-hover:text-white transition-colors" />
                        </button>
                    </div>
                </div>

                {/* 🎙️ M-3: voice status strip (spoken confirmations / errors) */}
                {(voiceStatus || micError) && step !== "done" && (
                    <div
                        data-testid="voice-checkout-status"
                        className="px-6 py-2 text-xs leading-relaxed text-emerald-300 bg-emerald-500/10 border-b border-white/10"
                    >
                        {micError
                            ? (micError === "voice_unsupported"
                                ? "Voice needs Chrome on Android"
                                : "Didn't catch that — please try again")
                            : voiceStatus}
                    </div>
                )}

                {/* ===== STEP 1: CART ITEMS ===== */}
                {step === "cart" && (
                    <>
                        <div className="flex-grow overflow-y-auto p-6 flex flex-col gap-4">
                            {items.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-neutral-500 gap-3">
                                    <ShoppingBag size={40} opacity={0.3} />
                                    <p className="text-base font-light">మీ కార్ట్ ఖాళీగా ఉంది (Your cart is empty)</p>
                                    <p className="text-sm text-neutral-600">తాజా పంటలను బ్రౌజ్ చేయండి (Browse products in our store)</p>
                                </div>
                            ) : (
                                items.map((item: CartItem) => (
                                    <div key={item.id} className="flex flex-col gap-3 p-4 rounded-2xl bg-white/[0.03] border border-white/10">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-semibold text-white text-base">{item.name}</h3>
                                                <p className="text-neutral-400 text-xs mt-0.5">
                                                    {/* Phase 0a: cart prices are integer paise; render rupees */}
                                                    ₹{(item.individualPrice / 100).toFixed(2)} per {item.unit}
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => removeItem(item.id)}
                                                className="text-neutral-500 hover:text-red-400 text-xs font-medium transition-colors"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <div className="flex items-center gap-2 bg-black/40 rounded-full border border-white/10 px-1 py-1">
                                                <button
                                                    onClick={() => updateQuantity(item.id, item.quantity - (item.unit.toLowerCase() === 'kg' ? 0.25 : 1))}
                                                    className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 text-neutral-300"
                                                >
                                                    <Minus size={12} />
                                                </button>
                                                <span className="min-w-6 px-1 text-center font-medium text-white text-xs">{formatMeasureQuantity(item.quantity, item.unit)}</span>
                                                <button
                                                    onClick={() => updateQuantity(item.id, item.quantity + (item.unit.toLowerCase() === 'kg' ? 0.25 : 1))}
                                                    className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 text-neutral-300"
                                                >
                                                    <Plus size={12} />
                                                </button>
                                            </div>
                                            <span className="font-bold text-white text-lg">
                                                ₹{(Math.round(item.individualPrice * item.quantity) / 100).toFixed(2)}
                                            </span>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="p-6 border-t border-white/10 bg-black/40">
                            {/* M1-b (r225f): neighborhood pod banners removed — the
                                "team price" they teased never had a server-side
                                pricing rule; matchedCluster still rides the checkout
                                payload for cluster attribution only. */}
                            <div className="flex justify-between items-end mb-4">
                                <span className="text-neutral-400 font-medium text-sm uppercase">Subtotal</span>
                                <span className="text-xl font-bold text-white">₹{(getTotal() / 100).toFixed(2)}</span>
                            </div>

                            {/* Phase 0a honest-total: the historical "Logistics
                                Fee" block (+₹50 / −₹20) was client-only fiction
                                — the server never charged it, so the drawer
                                showed a total the checkout would not compute.
                                Removed per the honest-UX mandate; introducing a
                                REAL fee is a server-side product decision for
                                the Arbiter, not a client-side constant. */}

                            {/* Coupon Code Section */}
                            <div className="mb-4 pt-3 border-t border-white/5">
                                {!appliedCoupon ? (
                                    <div className="flex flex-col gap-2">
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                placeholder="Enter Coupon Code"
                                                value={couponCode}
                                                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                                                className="flex-1 bg-white/[0.05] border border-white/10 text-white rounded-xl py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                                            />
                                            <button
                                                onClick={handleApplyCoupon}
                                                disabled={!couponCode || isApplyingCoupon}
                                                className="px-4 py-2 bg-white/10 text-white text-sm font-bold rounded-xl hover:bg-white/20 disabled:opacity-50"
                                            >
                                                {isApplyingCoupon ? "..." : "Apply"}
                                            </button>
                                        </div>
                                        {couponError && <p className="text-xs text-red-400 mt-1">{couponError}</p>}
                                    </div>
                                ) : (
                                    <div className="flex justify-between items-center bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-xl">
                                        <div className="flex flex-col">
                                            <span className="text-xs text-emerald-500 font-bold">Coupon Applied: {appliedCoupon.code}</span>
                                            <span className="text-[10px] text-emerald-400">-₹{(appliedCoupon.discount / 100).toFixed(2)}</span>
                                        </div>
                                        <button onClick={() => setAppliedCoupon(null)} className="text-xs text-neutral-400 hover:text-white px-2">Remove</button>
                                    </div>
                                )}
                            </div>

                            <div className="flex justify-between items-end mb-1 pt-2 border-t border-white/5">
                                <span className="text-neutral-400 font-black text-sm uppercase">Grand Total</span>
                                <div className="text-right">
                                    <span className="text-3xl font-black text-white">
                                        ₹{((getTotal() - (appliedCoupon?.discount || 0)) / 100).toFixed(2)}
                                    </span>
                                </div>
                            </div>

                            {getTotal() < MIN_ORDER_AMOUNT && (
                                <div className="mb-3">
                                    {/* Truth Pass Batch C: honest minimum, shown as a progress meter —
                                        ₹have of ₹amount — instead of a bare warning. The free-delivery
                                        REFRAME (orders under ₹100 allowed with a fee) is a server-side
                                        fee mechanic deliberately deferred to the fast-follow PR with
                                        the Value Quick-Add (Antigravity's Batch C critique, accepted). */}
                                    <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden mb-2">
                                        <div
                                            className="h-full bg-amber-400 rounded-full transition-all"
                                            style={{ width: `${Math.min(100, (getTotal() / MIN_ORDER_AMOUNT) * 100)}%` }}
                                        />
                                    </div>
                                    <p className="text-xs text-amber-400 text-center font-medium bg-amber-500/10 border border-amber-500/20 rounded-xl py-2 px-3">
                                        {t("cart.min_order_warning", { amount: MIN_ORDER_AMOUNT / 100, diff: ((MIN_ORDER_AMOUNT - getTotal()) / 100).toFixed(0) })}
                                    </p>
                                </div>
                            )}

                            <button
                                onClick={handleProceedToDetails}
                                disabled={getTotal() < MIN_ORDER_AMOUNT}
                                className="w-full py-4 rounded-full bg-emerald-500 text-black font-bold text-base hover:bg-emerald-400 active:scale-[0.98] transition-all disabled:opacity-50"
                            >
                                చెక్‌అవుట్‌కు వెళ్లండి / Proceed to Checkout →
                            </button>
                        </div>
                    </>
                )}

                {/* ===== STEP 2: DELIVERY DETAILS FORM ===== */}
                {step === "details" && (
                    <>
                        <div className="flex-grow overflow-y-auto p-6 flex flex-col gap-5">
                            <p className="text-neutral-400 text-sm">డెలివరీ కోసం మీ వివరాలను పూరించండి (Please fill in your delivery details)</p>

                            <SavedAddressSelector 
                                onSelect={(addr) => { 
                                    setCustomerName(addr.name); 
                                    setCustomerPhone(addr.phone); 
                                    setCustomerAddress(addr.address); 
                                    checkNeighborhoodCluster(addr.address);
                                    setSaveNewAddress(false);
                                }} 
                            />

                            {/* Name */}
                            <div>
                                <label htmlFor="cart-customer-name" className="text-xs font-semibold text-neutral-400 uppercase tracking-widest mb-2 block">మీ పేరు / Your Name *</label>
                                <div className="relative">
                                    <User size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500" />
                                    <input
                                        id="cart-customer-name"
                                        type="text"
                                        placeholder="Enter your full name"
                                        value={customerName}
                                        onChange={(e) => setCustomerName(e.target.value)}
                                        className="w-full bg-white/[0.05] border border-white/10 text-white rounded-xl py-3 pl-11 pr-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 text-sm placeholder:text-neutral-600"
                                    />
                                </div>
                            </div>

                            {/* Phone */}
                            <div>
                                <label htmlFor="cart-customer-phone" className="text-xs font-semibold text-neutral-400 uppercase tracking-widest mb-2 block">ఫోన్ నంబర్ / Phone Number *</label>
                                <div className="relative">
                                    <Phone size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500" />
                                    <input
                                        id="cart-customer-phone"
                                        type="tel"
                                        placeholder="9876543210"
                                        value={customerPhone}
                                        onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                                        className="w-full bg-white/[0.05] border border-white/10 text-white rounded-xl py-3 pl-11 pr-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 text-sm tracking-wider placeholder:text-neutral-600"
                                    />
                                </div>
                            </div>

                            {/* Address */}
                            <div>
                                <label htmlFor="cart-customer-address" className="text-xs font-semibold text-neutral-400 uppercase tracking-widest mb-2 block">డెలివరీ చిరునామా / Delivery Address *</label>
                                <div className="relative">
                                    <MapPin size={16} className="absolute left-4 top-4 text-neutral-500" />
                                    <textarea
                                        id="cart-customer-address"
                                        placeholder="Flat/House No, Street, Area, City, PIN"
                                        value={customerAddress}
                                        onChange={(e) => {
                                            setCustomerAddress(e.target.value);
                                            checkNeighborhoodCluster(e.target.value);
                                        }}
                                        rows={3}
                                        className="w-full bg-white/[0.05] border border-white/10 text-white rounded-xl py-3 pl-11 pr-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 text-sm placeholder:text-neutral-600 resize-none"
                                    />
                                </div>
                                <label className="flex items-center gap-2 mt-3 cursor-pointer group">
                                    <input 
                                        type="checkbox" 
                                        checked={saveNewAddress}
                                        onChange={(e) => setSaveNewAddress(e.target.checked)}
                                        className="w-4 h-4 rounded bg-white/5 border-white/20 text-emerald-500 focus:ring-emerald-500/50 focus:ring-offset-0 focus:ring-1 transition-all"
                                    />
                                    <span className="text-xs text-neutral-400 group-hover:text-neutral-300 transition-colors">Save this address for future orders</span>
                                </label>
                            </div>

                            {/* Farmer Tipping (Expert Upgrade) */}
                            <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-2xl p-4">
                                <div className="flex items-center gap-2 mb-3">
                                    <Sparkles size={14} className="text-emerald-500" />
                                    <span className="text-[10px] font-black text-white uppercase tracking-[0.2em]">Support Your Organic Farmer</span>
                                </div>
                                <p className="text-[10px] text-neutral-500 mb-3 leading-relaxed">
                                    100% of this tip goes directly to the farmer to support their transition to natural farming.
                                </p>
                                <div className="flex gap-2">
                                    {/* Phase 0a: tip values are integer paise (1000p = ₹10) */}
                                    {[1000, 2000, 5000].map((amount) => (
                                        <button
                                            key={amount}
                                            onClick={() => setFarmerTip(farmerTip === amount ? 0 : amount)}
                                            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all border ${farmerTip === amount 
                                                ? 'bg-emerald-500 border-emerald-500 text-black shadow-lg shadow-emerald-500/20' 
                                                : 'bg-white/5 border-white/10 text-neutral-400 hover:border-white/20'}`}
                                        >
                                            ₹{amount / 100}
                                        </button>
                                    ))}
                                    <button
                                        onClick={() => setFarmerTip(0)}
                                        className={`px-3 py-2 rounded-xl text-[10px] font-bold border ${farmerTip === 0 ? 'bg-white/10 border-white/20 text-white' : 'bg-transparent border-white/5 text-neutral-600'}`}
                                    >
                                        None
                                    </button>
                                </div>
                            </div>

                            {/* Payment Method Details */}
                            <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-2xl p-4 flex items-center justify-between">
                                <div>
                                    <span className="text-[10px] font-black text-white uppercase tracking-[0.2em] block mb-1">Payment Method</span>
                                    <span className="text-xs font-semibold text-emerald-400">Pay on Harvest</span>
                                    <span className="text-[10px] text-neutral-500 block mt-0.5">UPI or Cash on Delivery at your doorstep</span>
                                </div>
                                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-full px-3 py-1 text-[9px] font-black text-emerald-400 uppercase tracking-widest shrink-0">
                                    Doorstep
                                </div>
                            </div>

                            {/* Order Summary */}
                            <div className="bg-white/[0.03] border border-white/[0.08] rounded-xl p-4">
                                <p className="text-xs text-neutral-400 uppercase tracking-widest mb-3 font-semibold">Order Summary</p>
                                {items.map((item: CartItem) => (
                                    <div key={item.id} className="flex justify-between text-sm py-1">
                                        <span className="text-neutral-300">{item.name} × {formatMeasureQuantity(item.quantity, item.unit)}</span>
                                        <span className="text-white font-medium">₹{(Math.round(item.individualPrice * item.quantity) / 100).toFixed(2)}</span>
                                    </div>
                                ))}
                                <div className="border-t border-white/10 mt-2 pt-2 flex justify-between">
                                    <span className="text-white font-bold text-sm uppercase">Items Total</span>
                                    <span className="text-white font-bold">₹{(getTotal() / 100).toFixed(2)}</span>
                                </div>
                                {farmerTip > 0 && (
                                    <div className="flex justify-between text-emerald-500 text-xs mt-1">
                                        <span>Farmer Support Tip</span>
                                        <span>+ ₹{(farmerTip / 100).toFixed(2)}</span>
                                    </div>
                                )}
                                {appliedCoupon && (
                                    <div className="flex justify-between text-emerald-500 text-xs mt-1">
                                        <span>Coupon ({appliedCoupon.code})</span>
                                        <span>- ₹{(appliedCoupon.discount / 100).toFixed(2)}</span>
                                    </div>
                                )}
                                <div className="border-t border-white/10 mt-2 pt-2 flex justify-between">
                                    <span className="text-white font-bold">Grand Total</span>
                                    {/* Phase 0a honest-total: matches the server's
                                        verifiedTotal = serverComputedTotal + tip − coupon. */}
                                    <span className="text-emerald-500 font-bold text-xl">₹{((getTotal() + farmerTip - (appliedCoupon?.discount || 0)) / 100).toFixed(2)}</span>
                                </div>
                            </div>

                            {formError && (
                                <p className="text-red-400 text-sm text-center bg-red-500/10 border border-red-500/20 rounded-xl py-2 px-3">
                                    {formError}
                                </p>
                            )}
                        </div>

                        <div className="p-6 border-t border-white/10 bg-black/40 flex flex-col gap-3">
                            <button
                                onClick={handlePlaceOrder}
                                disabled={isCheckingOut || !isOnline}
                                className="w-full py-4 rounded-full bg-emerald-500 text-black font-bold text-base hover:bg-emerald-400 active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {isCheckingOut ? (
                                    <><Loader2 size={18} className="animate-spin" /> ఆర్డర్ అవుతోంది / Placing Order...</>
                                ) : !isOnline ? (
                                    "Offline — Reconnect to Order"
                                ) : (
                                    "ఆర్డర్ చేయండి / Place Order"
                                )}
                            </button>
                            <button
                                onClick={() => setStep("cart")}
                                className="w-full py-3 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300 font-medium text-sm hover:bg-white/[0.08] transition-all"
                            >
                                ← కార్ట్‌కు తిరిగి వెళ్లండి / Back to Cart
                            </button>
                        </div>
                    </>
                )}

                {/* ===== STEP 3: ORDER CONFIRMED ===== */}
                {step === "done" && (
                    <div className="flex-grow flex flex-col items-center justify-center p-8 text-center">
                        <CheckCircle2 size={56} className="text-emerald-500 mb-6" />
                        <h2 className="text-2xl font-bold text-white mb-2">ఆర్డర్ పూర్తయింది! (Order Placed!)</h2>
                        <p className="text-neutral-400 mb-4 text-sm">మీ ఆర్డర్ నమోదు చేయబడింది. నిర్ధారణ కోసం వాట్సాప్ చూడండి. (Your order has been placed. Check WhatsApp for confirmation.)</p>

                        <div className="bg-black/50 rounded-2xl p-4 mb-5 border border-white/10 w-full max-w-xs">
                            <p className="text-xs text-neutral-500 uppercase tracking-widest mb-1">ఆర్డర్ సంఖ్య / Order Number</p>
                            <p className="text-xl font-bold text-emerald-400 tracking-widest">{orderNumber}</p>
                        </div>

                        {verifiedTotal !== null && (
                            <div className="bg-black/50 rounded-2xl p-4 mb-5 border border-white/10 w-full max-w-xs">
                                <p className="text-xs text-neutral-500 uppercase tracking-widest mb-1">చెల్లించవలసిన తుది మొత్తం / Final Verified Total</p>
                                {/* N-2 (r225f): the server's number, not the client's —
                                    verifiedTotal is integer paise; + farmerTip = the amount
                                    collected on harvest. Self-corrects stale cached
                                    bundles that still show a team-tier total. */}
                                <p className="text-xl font-bold text-emerald-400">₹{((verifiedTotal + farmerTip) / 100).toFixed(2)}</p>
                            </div>
                        )}

                        {/* 🔧 PROGRESSIVE REGISTRATION: Swiggy/Zepto pattern — */}
                        {/* Guest checkout first, then offer to save details.       */}
                        {/* The phone they gave IS their identity. OTP verifies it.*/}
                        {!savedAccount ? (
                            <div className="w-full max-w-xs bg-gradient-to-br from-emerald-500/10 to-emerald-900/10 border border-emerald-500/20 rounded-2xl p-4 mb-4 text-left">
                                <div className="flex items-center gap-2 mb-2">
                                    <Star size={14} className="text-emerald-400 fill-emerald-400" />
                                    <p className="text-white font-black text-xs uppercase tracking-widest">Save for Next Time</p>
                                </div>
                                <p className="text-neutral-400 text-[11px] leading-relaxed mb-3">
                                    Get your order history &amp; faster checkout. We'll verify your phone <span className="text-emerald-400 font-bold">{customerPhone}</span> with a quick OTP.
                                </p>
                                <div className="flex gap-2">
                                    <button
                                        onClick={async () => {
                                            try {
                                                const supabase = getSupabase();
                                                const phone = customerPhone.startsWith('+') ? customerPhone : `+91${customerPhone.replace(/\D/g, '')}`;
                                                await supabase.auth.signInWithOtp({ phone });
                                                setSavedAccount(true);
                                            } catch (otpErr) {
                                                // Truth Pass: the old catch rendered the SAME success
                                                // message ("Check your WhatsApp") even when the OTP send
                                                // failed — a fabricated confirmation on the identity
                                                // path. Now we tell the truth.
                                                console.error('[CartDrawer] OTP send failed:', otpErr);
                                                setOtpSendFailed(true);
                                            }
                                        }}
                                        className="flex-1 py-2.5 bg-emerald-500 text-black rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-400 transition-all flex items-center justify-center gap-1.5"
                                    >
                                        Save my details <ArrowRight size={12} />
                                    </button>
                                    <button
                                        onClick={() => setSavedAccount(true)}
                                        className="px-3 py-2.5 bg-white/5 border border-white/10 text-neutral-500 rounded-xl text-[10px] font-bold hover:text-neutral-300 transition-colors"
                                    >
                                        Skip
                                    </button>
                                </div>
                            </div>
                        ) : otpSendFailed ? (
                            <div className="w-full max-w-xs bg-amber-500/5 border border-amber-500/20 rounded-2xl p-3 mb-4 flex items-center gap-3">
                                <p className="text-amber-400 text-[11px] font-bold">Could not send the verification message right now. You can still track this order with its number — no account needed.</p>
                            </div>
                        ) : (
                            <div className="w-full max-w-xs bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-3 mb-4 flex items-center gap-3">
                                <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                                <p className="text-emerald-400 text-[11px] font-bold">Check your WhatsApp for a verification link to access your order history.</p>
                            </div>
                        )}

                        <div className="flex flex-col gap-3 w-full max-w-xs">
                            <p className="text-xs text-neutral-400">
                                గెస్ట్ ఆర్డర్ రసీదు కోసం నిర్ధారణ సందేశంలోని లింక్‌ను చూడండి. / Guest receipt links are sent in the order confirmation when delivery is available.
                            </p>
                            <Link
                                href={`/store/receipt/${orderNumber}`}
                                className="w-full py-4 rounded-2xl bg-white/[0.05] border border-white/10 text-white font-black text-[10px] uppercase tracking-widest hover:bg-white/10 transition-all flex items-center justify-center gap-2"
                            >
                                <QrCode size={14} className="text-emerald-500" />
                                View Trust Receipt
                            </Link>
                            <button
                                onClick={handleClose}
                                className="w-full py-4 rounded-2xl bg-emerald-500 text-black font-black text-[10px] uppercase tracking-widest hover:bg-emerald-400 transition-all shadow-lg shadow-emerald-500/20"
                            >
                                Continue Shopping
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}
