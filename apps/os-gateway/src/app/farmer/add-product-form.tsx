"use client";

import { useState } from "react";
import { Plus, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

export function AddProductForm() {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const [formData, setFormData] = useState({
    name: "",
    price_per_unit: "",
    unit: "kg",
    available_quantity: "",
    description: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const payload = {
        name: formData.name,
        price_per_unit: Math.round(parseFloat(formData.price_per_unit) * 100), // convert to paise
        unit: formData.unit,
        available_quantity: parseFloat(formData.available_quantity),
        description: formData.description,
      };

      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add product");

      // Success
      setIsOpen(false);
      setFormData({ name: "", price_per_unit: "", unit: "kg", available_quantity: "", description: "" });
      router.refresh();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="px-4 py-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full font-bold text-xs flex items-center gap-2 hover:bg-emerald-500/20 transition-colors"
      >
        <Plus size={14} /> List New Crop
      </button>
    );
  }

  return (
    <div className="p-4 bg-white/[0.03] border border-white/10 rounded-2xl mb-4">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider">Add New Crop</h3>
        <button onClick={() => setIsOpen(false)} className="text-neutral-500 hover:text-white text-xs font-bold uppercase">Cancel</button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="fapf-name" className="block text-xs text-neutral-400 mb-1">Crop Name</label>
          <input
            id="fapf-name"
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50"
            placeholder="e.g. Tomato"
          />
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <label htmlFor="fapf-price" className="block text-xs text-neutral-400 mb-1">Price (₹ per unit)</label>
            <input
              id="fapf-price"
              type="number"
              step="0.01"
              required
              value={formData.price_per_unit}
              onChange={(e) => setFormData({ ...formData, price_per_unit: e.target.value })}
              className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50"
              placeholder="e.g. 45"
            />
          </div>
          <div className="w-24">
            <label htmlFor="fapf-unit" className="block text-xs text-neutral-400 mb-1">Unit</label>
            <select
              id="fapf-unit"
              value={formData.unit}
              onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
              className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50"
            >
              <option value="kg">kg</option>
              <option value="bunch">bunch</option>
              <option value="piece">piece</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="fapf-quantity" className="block text-xs text-neutral-400 mb-1">Available Quantity</label>
          <input
            id="fapf-quantity"
            type="number"
            step="0.1"
            required
            value={formData.available_quantity}
            onChange={(e) => setFormData({ ...formData, available_quantity: e.target.value })}
            className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50"
            placeholder="e.g. 100"
          />
        </div>

        <div>
          <label htmlFor="fapf-description" className="block text-xs text-neutral-400 mb-1">Description (Optional)</label>
          <textarea
            id="fapf-description"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50"
            placeholder="Brief details about the crop..."
            rows={2}
          />
        </div>

        {error && <p className="text-red-400 text-xs">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-sm rounded-lg transition-colors flex justify-center items-center gap-2 disabled:opacity-50"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
          List Crop
        </button>
      </form>
    </div>
  );
}
