import { getSupabaseServerAdmin } from "@/lib/supabase";

const TEAM_DISCOUNT = 0.70; // 30% off — must match MarketplaceProvider.getTeamPrice()

export interface ValidatedItem {
    product_id: string | null;
    quantity: number;
    price_locked: number;
    price_source: "canonical" | "fallback_mock";
    name: string;
}

export class PriceResolver {
    static async resolvePrices(items: any[], isApplyingTeamPrice: boolean): Promise<{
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
                if (product && Number(product.available_quantity ?? 0) < item.quantity) {
                    const err = new Error(
                        `"${item.name}" only has ${product.available_quantity} ${product.unit || 'units'} available.`
                    );
                    (err as any).code = 'OOS01';
                    (err as any).productId = item.id;
                    throw err;
                }

                priceLocked = isApplyingTeamPrice
                    ? Math.floor(canonicalPrice * TEAM_DISCOUNT)
                    : canonicalPrice;
                priceSource = "canonical";
            } else {
                if (process.env.NODE_ENV === 'production') {
                    throw new Error(`Product "${item.name}" is no longer available for purchase.`);
                }

                const fallbackPrice = isApplyingTeamPrice
                    ? (item.teamPrice ?? item.individualPrice ?? 0)
                    : (item.individualPrice ?? 0);

                priceLocked = fallbackPrice;
                priceSource = "fallback_mock";
            }

            orderItemsValidated.push({
                product_id: (isMock || !item.id) ? null : item.id,
                quantity: item.quantity,
                price_locked: priceLocked,
                price_source: priceSource,
                name: item.name
            });

            serverComputedTotal += priceLocked * item.quantity;
        }

        return { orderItemsValidated, serverComputedTotal };
    }
}
