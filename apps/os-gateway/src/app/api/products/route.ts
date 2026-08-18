import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { withFarmerAuth } from "@/lib/security/with-auth";
import { parseAndValidateJson, z } from "@/lib/security/validation";

const createProductSchema = z.object({
  name: z.string().min(2).max(120),
  price_per_unit: z.number().positive().max(50000), // paise
  unit: z.string().max(20).optional(),
  available_quantity: z.number().positive().max(100000),
  description: z.string().max(500).optional(),
}).strict();

export const POST = withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as NextRequest);
    const isLimited = await checkRateLimit(ip, "farmer_product_create", 10, 3600 * 1000); // 10 per hour
    if (isLimited) return apiError("Rate limit exceeded.", 429);

    const validation = await parseAndValidateJson(req as NextRequest, createProductSchema);
    if ("response" in validation) return validation.response;
    
    const { name, price_per_unit, unit, available_quantity, description } = validation.data;
    
    const supabase = getSupabaseServerAdmin();

    // Get farmer details
    const { data: farmer, error: farmerErr } = await supabase
      .from("farmers")
      .select("id, lat, lng")
      .eq("user_id", session.userId)
      .single();
      
    if (farmerErr || !farmer) return apiError("Farmer profile not found.", 404);

    // Insert product
    const { data: product, error: insertError } = await supabase
      .from("products")
      .insert([{
        farmer_id: farmer.id,
        name: name.trim(),
        price_per_unit,
        unit: unit || "kg",
        available_quantity,
        stock_available: available_quantity > 0,
        description: description?.trim() || "",
        is_active: true, // Auto-list based on schema default
      }])
      .select()
      .single();

    if (insertError) {
      console.error("[POST /api/products] Insert Error:", insertError);
      return apiError("Failed to create product listing");
    }

    // NEW: Fuzz GPS for API responses (Security Sprint L)
    const fuzzedLat = farmer.lat ? Math.round((farmer.lat + Number.EPSILON) * 100) / 100 : undefined;
    const fuzzedLng = farmer.lng ? Math.round((farmer.lng + Number.EPSILON) * 100) / 100 : undefined;

    return apiSuccess({ 
      product,
      farmer_location: fuzzedLat && fuzzedLng ? { lat: fuzzedLat, lng: fuzzedLng } : null 
    });
  } catch (err: any) {
    console.error("[POST /api/products] Unexpected Error:", err);
    return apiError(err.message || "Failed to create product.");
  }
});
