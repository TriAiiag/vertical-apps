import Link from "next/link";
import { Leaf } from "lucide-react";

export default function NotFound() {
    return (
        <div className="min-h-screen bg-neutral-950 text-white font-sans flex flex-col items-center justify-center p-6 text-center">
            <Leaf size={48} className="text-emerald-500 mb-6 opacity-50" />
            <h1 className="text-6xl font-bold mb-2">404</h1>
            <p className="text-neutral-400 text-lg mb-8">This page doesn&apos;t exist</p>
            <Link
                href="/store"
                className="px-6 py-3 rounded-full bg-emerald-500 text-black font-bold text-sm hover:bg-emerald-400 transition-all"
            >
                Go to Store
            </Link>
        </div>
    );
}
