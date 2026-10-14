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

import { getProduceCategory } from './produce-lexicon';

export function getCropCategory(cropName: string): string {
    if (!cropName) return 'Fresh Produce';
    
    // First try lexicon-based bilingual category resolution
    const lexiconCategory = getProduceCategory(cropName);
    if (lexiconCategory && lexiconCategory !== 'Vegetables') {
        return lexiconCategory;
    }

    for (const [key, category] of Object.entries(CROP_CATEGORY_MAP)) {
        if (cropName.toLowerCase().includes(key.toLowerCase())) {
            return category;
        }
    }
    
    return lexiconCategory || 'Fresh Produce';
}
