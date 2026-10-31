import { getSupabaseServerAdmin } from "@/lib/supabase";

export interface ValidatedItem {
    product_id: string | null;
    quantity: number;
    price_locked: number;
    price_source: "canonical" | "fallback_mock";
    name: string;
    /** NN-23 (r195): canonical unit from the products row — threads through
     * to the WhatsApp money message so bunch/piece items stop reading
     * "n కిలోలు". Optional for backward compat with mock-path callers. */
    unit?: string;
}

export class PriceResolver {
    static async resolvePrices(items: any[]): Promise<{
        orderItemsValidated: ValidatedItem[];
        serverComputedTotal: number;
    }> {
        const supabase = getSupabaseServerAdmin();
        
        // Collect all real product IDs (skip mock IDs)
        const realProductIds = items
            .map((item: any) => item.id)
            .filter((id: string) => id && !id.includes("mock"));

        let canonicalPrices: Record<string, number> = {};

        let productsList: any[] = [];

        if (realProductIds.length > 0) {
            const { data: products, error: priceError } = await supabase
                .from("products")
                .select("id, price_per_unit, available_quantity, unit")
                .in("id", realProductIds);

            if (priceError) {
                console.error("[PriceResolver] Price fetch failed:", priceError);
                throw new Error("Unable to verify product prices.");
            }
            
            productsList = products || [];

            canonicalPrices = Object.fromEntries(
                productsList.map((p: any) => [p.id, p.price_per_unit])
            );
        }

        const orderItemsValidated: ValidatedItem[] = [];
        let serverComputedTotal = 0;

        for (const item of items) {
            const isMock = !item.id || item.id.includes("mock");
            const canonicalPrice = item.id ? canonicalPrices[item.id] : undefined;

            let priceLocked: number;
            let priceSource: "canonical" | "fallback_mock";

            if (!isMock && item.id && canonicalPrice !== undefined) {
                const product = productsList.find(p => p.id === item.id);
                if (product) {
                    const unit = (product.unit || 'kg').toLowerCase();
                    // P0-1: Unit-aware quantity enforcement.
                    // kg items allow dyadic quarter increments (0.25, 0.50, 0.75, 1.0...).
                    // bunch/bundle/piece/etc. items enforce strict positive integers.
                    if (unit === 'kg' || unit === 'kilogram') {
                        if ((item.quantity * 4) % 1 !== 0 || item.quantity <= 0) {
                            throw new Error(`Invalid quantity for "${item.name}". Kilogram items must be in quarter-kilo increments (0.25, 0.5, 0.75, 1.0...).`);
                        }
                    } else {
                        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
                            throw new Error(`Invalid quantity for "${item.name}". Packaged or bundle items must be whole numbers.`);
                        }
                    }
                }

                if (product && Number(product.available_quantity ?? 0) < item.quantity) {
                    const err = new Error(
                        `"${item.name}" only has ${product.available_quantity} ${product.unit || 'units'} available.`
                    );
                    (err as any).code = 'OOS01';
                    (err as any).productId = item.id;
                    throw err;
                }

                // G-9 (r225f, issue #103): the canonical price is THE price.
                // The 30% "team discount" lived only in this file — no
                // checkout RPC ever took a team param — so deleting the
                // branch closes the client-flag-discount hole for every
                // rail. The accumulator below stays verbatim (eval probe
                // jayeon_evals.py:3111).
                priceLocked = canonicalPrice;
                priceSource = "canonical";
            } else {
                if (process.env.NODE_ENV === 'production') {
                    throw new Error(`Product "${item.name}" is no longer available for purchase.`);
                }

                const fallbackPrice = item.individualPrice ?? 0;

                priceLocked = fallbackPrice;
                priceSource = "fallback_mock";
            }

            const resolvedUnit = (() => {
                const product = (!isMock && item.id) ? productsList.find(p => p.id === item.id) : undefined;
                return (product?.unit || 'kg').toLowerCase();
            })();

            orderItemsValidated.push({
                product_id: (isMock || !item.id) ? null : item.id,
                quantity: item.quantity,
                price_locked: priceLocked,
                price_source: priceSource,
                name: item.name,
                unit: resolvedUnit
            });

            // P0-1 (Directive): Per-line integer paise rounding.
            // Guarantees bit-identical parity between TS accumulator and PostgreSQL SUM(ROUND(qty * price)).
            serverComputedTotal += Math.round(priceLocked * item.quantity);
        }

        return { orderItemsValidated, serverComputedTotal };
    }
}
