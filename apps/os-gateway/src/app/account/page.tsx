"use client"

import { useEffect, useState } from "react";
import { ArrowLeft, ShoppingBag, Heart, LogOut, User, MapPin, Clock, Wallet, Package } from "lucide-react";
import Link from "next/link";
import { getSupabase, signOut } from "../../lib/supabase";
import { NutrientCommandCenter } from "./nutrient-command-center";
import { FEATURE_FLAGS } from '@/lib/feature-flags';
import { useCartStore } from "../../lib/store";

interface Order {
    id: string;
    total_amount: number;
    status: string;
    created_at: string;
    eco_packaging_fee: number;
}

interface UserProfile {
    phone?: string;
    email?: string;
    id: string;
}

interface FamilyMember {
    id?: string;
    name: string;
    age: string;
    conditions: string;
}

const STATUS_COLORS: Record<string, string> = {
    PENDING_HARVEST: "text-amber-400 bg-amber-500/10 border-amber-500/20",
    HARVESTED: "text-blue-400 bg-blue-500/10 border-blue-500/20",
    OUT_FOR_DELIVERY: "text-purple-400 bg-purple-500/10 border-purple-500/20",
    COMPLETED: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
};

const STATUS_LABELS: Record<string, string> = {
    PENDING_HARVEST: "🌱 Pending Harvest",
    HARVESTED: "🥬 Harvested",
    OUT_FOR_DELIVERY: "🚚 Out for Delivery",
    COMPLETED: "✅ Delivered",
};

export default function AccountPage() {
    const [user, setUser] = useState<UserProfile | null>(null);
    const [orders, setOrders] = useState<Order[]>([]);
    const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
    const [isAddingMember, setIsAddingMember] = useState(false);
    const [newMember, setNewMember] = useState<FamilyMember>({ name: "", age: "", conditions: "" });
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        const supabase = getSupabase();

        supabase.auth.getSession().then(async ({ data: { session } }) => {
            if (!session?.user) {
                window.location.href = "/login?redirectTo=/account";
                return;
            }

            setUser({
                id: session.user.id,
                phone: session.user.phone,
                email: session.user.email,
            });

            // Fetch orders
            const { data: ordersData, error: ordersError } = await supabase
                .from('orders')
                .select('*')
                .eq('customer_id', session.user.id)
                .order('created_at', { ascending: false })
                .limit(20);
            
            if (ordersError) {
                console.error("Orders fetch error:", ordersError);
                setErrorMsg("Could not load your orders. Please try again.");
            }
            setOrders(ordersData || []);

            // Fetch family members
            const { data: familyData, error: familyError } = await supabase
                .from('family_members')
                .select('*')
                .eq('user_id', session.user.id);
                
            if (familyError) {
                console.error("Family fetch error:", familyError);
            }
            setFamilyMembers(familyData || []);

            setLoading(false);
        });
    }, []);

    const handleAddMember = async () => {
        if (!newMember.name || !newMember.age) return;

        const supabase = getSupabase();
        const { data, error } = await (supabase as any)
            .from('family_members')
            .insert([{
                user_id: user?.id,
                name: newMember.name,
                age: parseInt(newMember.age),
                conditions: newMember.conditions.split(',').map(s => s.trim()).filter(Boolean)
            }])
            .select()
            .single();

        if (!error && data) {
            setFamilyMembers([...familyMembers, { ...data, conditions: (data as any).conditions.join(', ') }]);
            setIsAddingMember(false);
            setNewMember({ name: "", age: "", conditions: "" });
        }
    };

    const handleSignOut = async () => {
        await signOut();
        window.location.href = "/store";
    };

    const handleReorder = async (orderId: string) => {
        try {
            setLoading(true);
            const supabase = getSupabase();
            
            const { data: orderItems, error: itemsError } = await supabase
                .from('order_items')
                .select('product_id, quantity')
                .eq('order_id', orderId);
                
            if (itemsError || !orderItems) throw new Error("Could not fetch order items");

            const productIds = orderItems.map(item => item.product_id);
            const { data: products, error: productsError } = await supabase
                .from('products')
                .select('id, name, price_per_unit, unit, available_quantity, is_active')
                .in('id', productIds)
                .eq('is_active', true);

            if (productsError || !products) throw new Error("Could not fetch current products");

            const { addItem, updateQuantity } = useCartStore.getState();
            
            let addedCount = 0;
            for (const item of orderItems) {
                const product = products.find(p => p.id === item.product_id);
                if (product && product.available_quantity > 0) {
                    const quantityToAdd = Math.min(item.quantity, product.available_quantity);
                    addItem({
                        id: product.id,
                        name: product.name,
                        individualPrice: product.price_per_unit,
                        teamPrice: product.price_per_unit * 0.9, // Approximation for team price
                        unit: product.unit || 'kg'
                    });
                    updateQuantity(product.id, quantityToAdd);
                    addedCount++;
                }
            }

            if (addedCount > 0) {
                window.location.href = "/store";
            } else {
                setErrorMsg("None of the items from this order are currently available.");
            }
        } catch (e: any) {
            console.error("Reorder failed:", e);
            setErrorMsg("Failed to reorder. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center">
                <div className="animate-pulse text-neutral-600 text-lg">Loading your account...</div>
                {errorMsg && <div className="text-red-400 mt-4 text-sm">{errorMsg}</div>}
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-neutral-950 font-sans text-white pb-24 relative overflow-hidden">
            {errorMsg && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-4 text-center text-sm sticky top-0 z-50">
                    {errorMsg}
                </div>
            )}
            {/* Ambient Background */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/10 via-neutral-950 to-neutral-950 pointer-events-none" />

            {/* Header */}
            <div className="sticky top-0 w-full bg-neutral-950/60 border-b border-white/10 backdrop-blur-2xl py-4 px-6 sm:px-8 flex justify-between items-center z-50">
                <Link href="/store" className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
                    <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="text-xs font-semibold tracking-widest uppercase">Back to Store</span>
                </Link>
                <span className="text-xl font-light text-white tracking-[0.3em] uppercase hidden sm:block">
                    My <span className="font-bold text-emerald-500">Account</span>
                </span>
                <button
                    onClick={handleSignOut}
                    className="flex items-center gap-2 px-4 py-2 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold tracking-wider hover:bg-red-500/20 transition-all"
                >
                    <LogOut size={14} />
                    <span className="hidden sm:inline">Logout</span>
                </button>
            </div>

            <main className="z-10 max-w-4xl mx-auto flex flex-col gap-8 mt-8 px-6 relative">
                {/* Profile Card */}
                <div className="bg-white/[0.03] border border-white/10 backdrop-blur-xl rounded-3xl p-8">
                    <div className="flex items-center gap-6">
                        <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-500/30 flex items-center justify-center">
                            <User size={28} className="text-emerald-400" />
                        </div>
                        <div>
                            <h2 className="text-2xl font-bold tracking-tight">
                                {user?.phone ? `+91 ${user.phone.slice(-10)}` : user?.email || "Customer"}
                            </h2>
                            <p className="text-neutral-500 text-sm mt-1 flex items-center gap-2">
                                <MapPin size={12} />
                                Jayeone Farms Customer
                            </p>
                        </div>
                    </div>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5 text-center">
                        <Package size={20} className="text-emerald-400 mx-auto mb-2" />
                        <p className="text-2xl font-bold text-white">{orders.length}</p>
                        <p className="text-xs text-neutral-500 font-medium mt-1">Total Orders</p>
                    </div>
                    <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5 text-center">
                        <Heart size={20} className="text-pink-400 mx-auto mb-2" />
                        <p className="text-2xl font-bold text-white">{familyMembers.length}</p>
                        <p className="text-xs text-neutral-500 font-medium mt-1">Family Members</p>
                    </div>
                    {FEATURE_FLAGS.loyaltyPoints && (
                        <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5 text-center">
                            <Clock size={20} className="text-blue-400 mx-auto mb-2" />
                            <p className="text-2xl font-bold text-white">0</p>
                            <p className="text-xs text-neutral-500 font-medium mt-1">Points Earned</p>
                        </div>
                    )}
                    {FEATURE_FLAGS.refundBalance && (
                        <div className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5 text-center">
                            <Wallet size={20} className="text-amber-400 mx-auto mb-2" />
                            <p className="text-2xl font-bold text-white">₹0</p>
                            <p className="text-xs text-neutral-500 font-medium mt-1">Refund Balance</p>
                        </div>
                    )}
                </div>

                {/* Family Vitality Dashboard */}
                <NutrientCommandCenter
                    members={familyMembers.map(m => ({
                        ...m,
                        age: parseInt(m.age),
                        conditions: m.conditions.split(',').map(c => c.trim()).filter(Boolean)
                    }))}
                />

                {/* Family Health Profile */}
                <div>
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                            <Heart size={18} className="text-pink-400" />
                            Family Health Profile
                        </h3>
                        <button
                            onClick={() => setIsAddingMember(true)}
                            className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20"
                        >
                            + Add Member
                        </button>
                    </div>

                    {isAddingMember && (
                        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-6 mb-4 animate-in fade-in slide-in-from-top-4">
                            <h4 className="text-sm font-bold text-white mb-4">Add Family Member</h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                                <input
                                    type="text"
                                    placeholder="Name"
                                    className="bg-neutral-900 border border-white/10 rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-emerald-500"
                                    value={newMember.name}
                                    onChange={e => setNewMember({ ...newMember, name: e.target.value })}
                                />
                                <input
                                    type="number"
                                    placeholder="Age"
                                    className="bg-neutral-900 border border-white/10 rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-emerald-500"
                                    value={newMember.age}
                                    onChange={e => setNewMember({ ...newMember, age: e.target.value })}
                                />
                                <input
                                    type="text"
                                    placeholder="Health Conditions (e.g. Diabetes, BP)"
                                    className="sm:col-span-2 bg-neutral-900 border border-white/10 rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-emerald-500"
                                    value={newMember.conditions}
                                    onChange={e => setNewMember({ ...newMember, conditions: e.target.value })}
                                />
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={handleAddMember}
                                    className="px-6 py-2 bg-emerald-500 text-black font-bold rounded-full text-xs"
                                >
                                    Save Profile
                                </button>
                                <button
                                    onClick={() => setIsAddingMember(false)}
                                    className="px-6 py-2 bg-white/5 text-white font-bold rounded-full text-xs"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    )}

                    {familyMembers.length === 0 ? (
                        <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-10 text-center">
                            <Heart size={40} className="text-neutral-700 mx-auto mb-4" />
                            <p className="text-neutral-500 font-light">Add your family&apos;s health info for personalized nutritional advice.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {familyMembers.map((member, i) => (
                                <div key={i} className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-5 hover:bg-white/[0.05] transition-colors">
                                    <div className="flex justify-between items-start mb-2">
                                        <h4 className="font-bold text-white">{member.name}</h4>
                                        <span className="text-xs text-neutral-500">{member.age} years</span>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {member.conditions.split(',').map((c, idx) => (
                                            <span key={idx} className="px-2 py-0.5 rounded-full bg-white/[0.05] text-[10px] text-neutral-400 font-medium">
                                                {c.trim()}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Order History */}
                <div>
                    <h3 className="text-lg font-bold text-white tracking-tight mb-4 flex items-center gap-2">
                        <ShoppingBag size={18} className="text-emerald-400" />
                        Order History
                    </h3>

                    {orders.length === 0 ? (
                        <div className="bg-white/[0.02] border border-white/[0.05] rounded-2xl p-10 text-center">
                            <ShoppingBag size={40} className="text-neutral-700 mx-auto mb-4" />
                            <p className="text-neutral-500 font-light">No orders yet</p>
                            <Link href="/store" className="mt-4 inline-block px-6 py-2.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm font-bold hover:bg-emerald-500/20 transition-all">
                                Start Shopping
                            </Link>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-4">
                            {orders.map((order) => (
                                <div key={order.id} className="bg-white/[0.03] border border-white/[0.05] rounded-2xl p-6 flex justify-between items-center hover:bg-white/[0.05] transition-colors">
                                    <div>
                                        <p className="text-white font-semibold">
                                            {/* Phase 0a: paise → rupees; the "eco-box" fee
                                                mention removed — no such fee exists in the
                                                ledger (see receipt-page note). */}
                                            ₹{(order.total_amount / 100).toFixed(2)}
                                        </p>
                                        <p className="text-neutral-500 text-xs mt-1">
                                            {new Date(order.created_at).toLocaleDateString('en-IN', {
                                                day: 'numeric', month: 'short', year: 'numeric',
                                                hour: '2-digit', minute: '2-digit'
                                            })}
                                        </p>
                                    </div>
                                    <div className="flex flex-col gap-2 items-end">
                                        <span className={`px-3 py-1.5 rounded-full text-[10px] font-bold tracking-wider uppercase border ${STATUS_COLORS[order.status] || 'text-neutral-400 bg-neutral-800 border-neutral-700'}`}>
                                            {STATUS_LABELS[order.status] || order.status}
                                        </span>
                                        <button 
                                            onClick={() => handleReorder(order.id)}
                                            className="px-3 py-1 bg-white/5 hover:bg-white/10 text-white text-[10px] font-bold rounded-full transition-colors border border-white/10"
                                        >
                                            Re-order
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
}
