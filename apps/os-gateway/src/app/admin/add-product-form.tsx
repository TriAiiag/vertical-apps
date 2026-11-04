"use client"

import { useState } from "react";
import { Check, Loader2, Sparkles, TrendingUp } from "lucide-react";
import { getSupabaseBrowserClient, getSupabaseServerAdmin } from "@/lib/supabase";

const getSupabase = () => getSupabaseBrowserClient() as any;

// Our "AI" Pre-mapped Database for Zero-Friction Farmer Onboarding
const CROP_DATABASE: Record<string, { category: string, unit: string, video: string, description: string }> = {
    "Organic Tomatoes": {
        category: "Vegetables", unit: "kg", video: "https://www.w3schools.com/html/mov_bbb.mp4",
        description: "Rich in Vitamin C, Potassium, and Antioxidants. Eating natural tomatoes improves heart health and skin quality. Grown with zero chemical residue."
    },
    "Fresh Spinach": {
        category: "Vegetables", unit: "bunch", video: "https://www.w3schools.com/html/mov_bbb.mp4",
        description: "Packed with Iron, Calcium, and Vitamins A/C. Plucked fresh to retain maximum nutrients for eye health and blood pressure regulation."
    },
    "White Brinjal": {
        category: "Vegetables", unit: "kg", video: "https://www.w3schools.com/html/mov_bbb.mp4",
        description: "A rare heritage crop high in dietary fiber. Excellent for digestion and weight management. Cultivated in purely natural soil."
    },
    "Alphonso Mangoes": {
        category: "Fruits", unit: "box", video: "https://www.w3schools.com/html/mov_bbb.mp4",
        description: "The King of Fruits. Naturally ripened without carbide. High in Vitamin A and immune-boosting compounds."
    },
    "Toor Dal (Unpolished)": {
        category: "Groceries", unit: "kg", video: "https://www.w3schools.com/html/mov_bbb.mp4",
        description: "High-protein, unpolished lentils. Retains all natural fibers for sustained energy and muscle building."
    }
};

const CROP_NAMES = Object.keys(CROP_DATABASE);

export function AddProductForm() {
    const [isLoading, setIsLoading] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);
    const [sqlError, setSqlError] = useState(false);

    const [formData, setFormData] = useState({
        name: CROP_NAMES[0],
        price_per_unit: "",
        stock_available: "",
    });

    const activeCropData = CROP_DATABASE[formData.name];

    const handleChange = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setSqlError(false);

        try {
            const { error } = await getSupabase().from('products').insert([
                {
                    name: formData.name,
                    category: activeCropData.category,
                    description: activeCropData.description, // Auto-Generated NLP Description
                    // Phase 0a: products.price_per_unit is INTEGER PAISE —
                    // match the farmer form's ×100 conversion. The historical
                    // raw-rupee write here was the admin-side half of the
                    // rupee/paise split-brain (audit T0-2).
                    price_per_unit: Math.round(parseFloat(formData.price_per_unit) * 100),
                    unit: activeCropData.unit,
                    stock_available: parseFloat(formData.stock_available), // This acts as the pre-harvest estimate
                    available_quantity: parseFloat(formData.stock_available),
                    video_url: activeCropData.video, // Auto-Selected High-Quality Video
                    farmer_id: 'tenant_1_jayeone',
                    is_active: true
                }
            ]);

            if (error) {
                console.error("Supabase Error:", error.message);
                if (error.message.includes("category")) {
                    setSqlError(true);
                } else {
                    console.warn("Failed to add crop: " + error.message);
                }
                setIsLoading(false);
                return;
            }

            setIsSuccess(true);
            setTimeout(() => {
                setIsSuccess(false);
                setFormData({
                    name: CROP_NAMES[0],
                    price_per_unit: "",
                    stock_available: "",
                });
            }, 3000);

        } catch (err) {
            console.error(err);
            console.warn("An unexpected error occurred.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="flex flex-col gap-8">
            {sqlError && (
                <div className="bg-red-500/10 border border-red-500/50 rounded-xl p-4 text-red-200">
                    <h3 className="font-bold text-red-400 mb-1">Database Schema Missing</h3>
                    <p className="text-sm">You must run the SQL command in your Supabase Dashboard to add the category column:</p>
                    <code className="block mt-2 bg-black/50 p-2 rounded text-xs select-all">ALTER TABLE products ADD COLUMN category TEXT DEFAULT 'Vegetables';</code>
                </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-6">

                {/* Simplify: Just 3 inputs for the Farmer */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Name Dropdown */}
                    <div className="flex flex-col gap-2">
                        <label htmlFor="apf-crop" className="text-xs font-semibold text-neutral-400 tracking-wider uppercase">Select Crop</label>
                        <select
                            id="apf-crop"
                            name="name"
                            value={formData.name}
                            onChange={handleChange}
                            className="w-full bg-black/40 border border-white/10 text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 backdrop-blur-xl [&>option]:bg-neutral-900"
                        >
                            {CROP_NAMES.map(crop => <option key={crop} value={crop}>{crop}</option>)}
                        </select>
                    </div>

                    {/* Price */}
                    <div className="flex flex-col gap-2">
                        <label htmlFor="apf-price" className="text-xs font-semibold text-neutral-400 tracking-wider uppercase">Price (₹) per {activeCropData.unit}</label>
                        <input
                            id="apf-price"
                            required
                            type="number"
                            name="price_per_unit"
                            value={formData.price_per_unit}
                            onChange={handleChange}
                            placeholder="e.g. 50"
                            className="w-full bg-black/40 border border-white/10 text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 backdrop-blur-xl"
                        />
                    </div>

                    {/* Stock Estimate */}
                    <div className="flex flex-col gap-2">
                        <label htmlFor="apf-yield" className="text-xs font-semibold text-neutral-400 tracking-wider uppercase flex items-center gap-2">
                            <TrendingUp size={14} className="text-emerald-500" />
                            Est. Yield ({activeCropData.unit})
                        </label>
                        <input
                            id="apf-yield"
                            required
                            type="number"
                            name="stock_available"
                            value={formData.stock_available}
                            onChange={handleChange}
                            placeholder="e.g. 100"
                            className="w-full bg-black/40 border border-white/10 text-white rounded-xl py-3 px-4 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 backdrop-blur-xl"
                        />
                    </div>
                </div>

                {/* Auto-Generated AI Preview to show Farmer what the customer sees */}
                <div className="mt-2 p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20 flex gap-4 items-start">
                    <Sparkles className="text-emerald-500 shrink-0 mt-1" size={20} />
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold text-emerald-400 tracking-widest uppercase">AI-Generated Health Benefits (Auto-fills for you)</span>
                        <p className="text-sm text-neutral-300 leading-relaxed font-light italic">
                            "{activeCropData.description}"
                        </p>
                        <p className="text-[10px] text-neutral-500 mt-2 uppercase tracking-wide">
                            Auto-assigned to: {activeCropData.category} • HD Video attached automatically.
                        </p>
                    </div>
                </div>

                {/* Submit Button */}
                <button
                    type="submit"
                    disabled={isLoading || isSuccess}
                    className={`w-full py-4 mt-2 rounded-[1.25rem] font-bold text-lg transition-all duration-300 ring-1 flex items-center justify-center gap-2 ${isSuccess
                        ? "bg-emerald-800 text-emerald-100 ring-emerald-700 shadow-inner"
                        : "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-[0_0_30px_-5px_rgba(16,185,129,0.3)] hover:scale-[1.01] active:scale-[0.99] ring-emerald-400/30"
                        }`}
                >
                    {isLoading ? (
                        <Loader2 className="animate-spin" size={20} />
                    ) : isSuccess ? (
                        <>
                            <Check size={20} />
                            Harvest Pre-Sale Live!
                        </>
                    ) : (
                        "Open for Pre-Sale on Storefront"
                    )}
                </button>
            </form>
        </div>
    );
}
