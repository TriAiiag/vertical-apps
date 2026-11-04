"use client"

import { useState, useEffect } from "react";
import { MapPin, Loader2, CheckCircle2 } from "lucide-react";
import toast from "react-hot-toast";
import { getSession } from "@/lib/supabase";

interface Address {
    id: string;
    name: string;
    phone: string;
    address: string;
    is_default: boolean;
}

interface Props {
    onSelect: (address: Address) => void;
}

function getCustomerPhone(): string {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem('jayeone-customer-phone') || '';
}

export function SavedAddressSelector({ onSelect }: Props) {
    const [addresses, setAddresses] = useState<Address[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedId, setSelectedId] = useState<string | null>(null);

    useEffect(() => {
        const phone = getCustomerPhone();
        if (!phone) {
            setLoading(false);
            return;
        }
        
        getSession().then(({ session }) => {
            const token = session?.access_token;
            return fetch(`/api/address?phone=${phone}`, {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
        })
        .then(r => r.json())
        .then(data => {
            if (data.addresses) {
                setAddresses(data.addresses);
                const def = data.addresses.find((a: Address) => a.is_default);
                if (def) {
                    setSelectedId(def.id);
                    onSelect(def);
                }
            }
        })
        .catch(console.error)
        .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="flex justify-center p-4"><Loader2 className="animate-spin text-neutral-500" size={20} /></div>;
    if (addresses.length === 0) return null;

    return (
        <div className="mb-4">
            <span id="saved-addresses-caption" className="text-xs font-semibold text-neutral-400 uppercase tracking-widest mb-3 block">Saved Addresses</span>
            <div className="flex flex-col gap-2" role="group" aria-labelledby="saved-addresses-caption">
                {addresses.map(addr => (
                    <button
                        type="button"
                        key={addr.id}
                        onClick={() => {
                            setSelectedId(addr.id);
                            onSelect(addr);
                        }}
                        className={`text-left p-3 rounded-xl border transition-colors flex items-start gap-3 ${selectedId === addr.id ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-white/[0.03] border-white/10 hover:border-white/20'}`}
                    >
                        <MapPin size={18} className={`mt-0.5 ${selectedId === addr.id ? 'text-emerald-500' : 'text-neutral-500'}`} />
                        <div className="flex-1">
                            <div className="flex items-center gap-2">
                                <span className="font-medium text-white text-sm">{addr.name}</span>
                                {addr.is_default && <span className="text-[10px] bg-white/10 px-1.5 py-0.5 rounded text-neutral-300">Default</span>}
                            </div>
                            <div className="text-xs text-neutral-400 mt-1">{addr.phone}</div>
                            <div className="text-xs text-neutral-500 line-clamp-1 mt-0.5">{addr.address}</div>
                        </div>
                        {selectedId === addr.id && <CheckCircle2 size={18} className="text-emerald-500" />}
                    </button>
                ))}
            </div>
            <div className="flex items-center gap-2 mt-6 mb-2">
                <div className="h-px bg-white/10 flex-1"></div>
                <span className="text-[10px] text-neutral-500 uppercase font-bold tracking-widest">Or enter new details</span>
                <div className="h-px bg-white/10 flex-1"></div>
            </div>
        </div>
    );
}

export async function saveAddress(name: string, phone: string, address: string, is_default: boolean = false) {
    try {
        const phoneStr = getCustomerPhone();
        if (!phoneStr) {
            toast.error("Please enter your phone number in checkout first to save an address.");
            return;
        }
        const { session } = await getSession();
        const token = session?.access_token;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;
        
        await fetch('/api/address', {
            method: 'POST',
            headers,
            body: JSON.stringify({ customer_phone: phoneStr, name, phone, address, is_default })
        });
    } catch (e) {
        console.error("Failed to save address", e);
    }
}
