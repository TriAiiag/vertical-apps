"use client"

import { useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

interface Notification {
    id: string;
    type: string;
    title: string;
    message: string;
    created_at: string;
}

export function NotificationInbox({ initialNotifications }: { initialNotifications: Notification[] }) {
    const [notifications, setNotifications] = useState(initialNotifications);
    const supabase = getSupabaseBrowserClient();

    const handleDismiss = async (id: string) => {
        // Optimistically remove from UI
        setNotifications(prev => prev.filter(n => n.id !== id));
        // Mark as read in database
        await supabase
            .from('farmer_notifications')
            .update({ is_read: true })
            .eq('id', id);
    };

    if (notifications.length === 0) return null;

    return (
        <section className="mt-8">
            <h2 className="text-neutral-500 text-xs font-bold uppercase tracking-widest mb-4">
                📬 Alerts <span className="text-amber-500">({notifications.length})</span>
            </h2>
            <div className="flex flex-col gap-3">
                {notifications.map((n) => (
                    <div key={n.id} className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-2xl relative">
                        <button
                            onClick={() => handleDismiss(n.id)}
                            className="absolute top-3 right-3 text-neutral-600 hover:text-white text-lg leading-none"
                            aria-label="Dismiss alert"
                        >
                            ×
                        </button>
                        <p className="text-amber-400 text-xs font-bold uppercase tracking-wide pr-6">
                            {n.title}
                        </p>
                        <p className="text-neutral-400 text-sm mt-1 leading-relaxed">
                            {n.message}
                        </p>
                        <p className="text-neutral-600 text-[10px] mt-2 font-mono">
                            {new Date(n.created_at).toLocaleDateString('en-IN', {
                                day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
                            })}
                        </p>
                    </div>
                ))}
            </div>
        </section>
    );
}
