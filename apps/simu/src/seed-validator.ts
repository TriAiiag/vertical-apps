// apps/simu/src/seed-validator.ts
// Validates that the mandatory kranthi_farm_seed.sql data is correctly loaded in Supabase

export async function validateSeedData(supabase: any) {
    console.log('🔍 Validating Sim2Real Seed Consistency...');
    
    // Check for Kranthi Farm
    const { data: kranthi, error: kError } = await supabase
        .from('farmers')
        .select('name')
        .eq('name', 'Kranthi Reddy')
        .single();

    if (kError || !kranthi) {
        console.error('❌ SEED ERROR: Kranthi Kumar not found in farmers table.');
        return false;
    }

    // Check for products
    const { count: productCount } = await supabase
        .from('products')
        .select('*', { count: 'exact', head: true });

    if (!productCount || productCount === 0) {
        console.warn('⚠️ SEED WARNING: No products found in the marketplace.');
    }

    console.log('✅ Seed Validation Passed.');
    return true;
}
