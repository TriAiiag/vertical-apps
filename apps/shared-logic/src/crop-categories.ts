/**
 * Crop to Category Mapper
 * Ensures that marketplace listings are correctly classified for store filtering
 * and predictive pricing logic.
 */

const CROP_CATEGORY_MAP: Record<string, string> = {
    'Tomato': 'Vegetables',
    'Organic Tomatoes': 'Vegetables',
    'Spinach': 'Leafy Greens',
    'Fresh Spinach': 'Leafy Greens',
    'Brinjal': 'Vegetables',
    'White Brinjal': 'Vegetables',
    'Sorghum': 'Grains',
    'Cotton': 'Cash Crops',
    'Groundnut': 'Legumes',
    'Turmeric': 'Spices',
    'Chilli': 'Spices',
};

export function getCropCategory(cropName: string): string {
    if (!cropName) return 'Fresh Produce';
    
    for (const [key, category] of Object.entries(CROP_CATEGORY_MAP)) {
        if (cropName.toLowerCase().includes(key.toLowerCase())) {
            return category;
        }
    }
    
    return 'Fresh Produce'; // Generic fallback
}
