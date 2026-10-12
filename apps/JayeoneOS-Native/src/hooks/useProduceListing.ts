import { useState, useCallback } from 'react';
import { ResultState } from './useFieldFeedback';
import { getCropCategory, runOfflineTriage } from '@jayeone/shared-logic';
import { fetchWithRetry } from '../lib/fetchWithRetry';
import { secureGet, TOKEN_KEY } from '../lib/secure-storage'; // 🔐 P0-M2 seam fix (Phase-6 audit)

export function useProduceListing() {
    const [showListingPortal, setShowListingPortal] = useState(false);
    const [listingPrice, setListingPrice] = useState('');
    const [listingQuantity, setListingQuantity] = useState('');
    const [listingNotes, setListingNotes] = useState('');
    const [listingUnit, setListingUnit] = useState('kg');

    const handleListProduct = useCallback(async (
        farmerId: string | null,
        listingPrice: string,
        listingQuantity: string,
        listingNotes: string,
        currentCrop: string,
        capturedImages: string[],
        lastScanId: string | null,
        currentLanguage: string,
        setResultPanel: (state: ResultState) => void,
        speakText: (text: string, lang: string) => void
    ) => {
        const parsedPrice = parseFloat(listingPrice);
        const parsedQuantity = parseFloat(listingQuantity);

        if (!listingPrice || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
            setResultPanel({ isVisible: true, type: 'error', title: 'Invalid Price', message: 'Enter a valid price greater than zero.' });
            return;
        }
        if (!listingQuantity || Number.isNaN(parsedQuantity) || parsedQuantity <= 0) {
            setResultPanel({ isVisible: true, type: 'error', title: 'Invalid Quantity', message: 'Enter a valid quantity in kg.' });
            return;
        }
        if (!farmerId) {
            setResultPanel({ isVisible: true, type: 'error', title: 'Farmer Identity Missing', message: 'Login required.' });
            return;
        }

        // If farmer typed field notes and we're offline, surface triage advice first
        if (listingNotes.trim() && !navigator.onLine) {
            const triageResult = runOfflineTriage(listingNotes);
            if (triageResult.signal !== 'unknown') {
                setResultPanel({
                    isVisible: true,
                    type: 'local',
                    title: triageResult.urgency === 'high' ? '⚠️ Field Alert' : 'ℹ️ Field Observation',
                    message: triageResult.advice,
                });
                await new Promise(resolve => setTimeout(resolve, 2800));
            }
        }

        setResultPanel({ isVisible: true, type: 'loading', title: 'Sovereign Listing', message: 'Publishing...' });

        try {
            const token = await secureGet(TOKEN_KEY); // 🔐 P0-M2: vault read (was localStorage — wiped by M-2 migration)
            const response = await fetchWithRetry(`${import.meta.env.VITE_GATEWAY_URL}/api/products/create`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    farmer_id: farmerId,
                    name: currentCrop,
                    // r128 (paise contract, issue #103): the gateway's
                    // price_per_unit is INTEGER PAISE (Phase 0a unification —
                    // public/products and checkout both read it as paise).
                    // The listing form collects RUPEES from the farmer;
                    // convert here or the product sells at 1/100th of the
                    // intended price at checkout.
                    price_per_unit: Math.round(parsedPrice * 100),
                    unit: listingUnit,
                    stock_available: parsedQuantity,
                    category: getCropCategory(currentCrop),
                    description: listingNotes || null,
                    image: capturedImages[0] || null,
                    last_scan_id: lastScanId
                })
            });

            if (response.ok) {
                const productData = await response.json();
                const productId = productData.product?.id;
                if (productId && lastScanId) {
                    // r128 (panel-B N1): the activation response was never
                    // checked — a 401/403 left the product is_active=false
                    // (invisible to customers) while the UI proclaimed
                    // "Produce Live!". Be honest about the partial state.
                    const activateRes = await fetchWithRetry(`${import.meta.env.VITE_GATEWAY_URL}/api/products/activate`, {
                        method: 'POST',
                        headers: { 
                            'Content-Type': 'application/json',
                            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
                        },
                        body: JSON.stringify({ product_id: productId, scan_id: lastScanId })
                    });
                    if (!activateRes.ok) {
                        setShowListingPortal(false);
                        setResultPanel({
                            isVisible: true,
                            type: 'local',
                            title: 'Saved — Activation Pending',
                            message: 'Your produce was saved but is not visible to buyers yet. It goes live once the safety verification passes.'
                        });
                        speakText('Listing saved. Activation pending.', currentLanguage);
                        return;
                    }
                }
                if (!lastScanId) {
                    // r133 honesty (#103): without a verification scan the
                    // product saves as is_active=false — the buyer CANNOT see
                    // it. Never celebrate a state the storefront does not
                    // offer. (The activation-ok path below is the only
                    // genuinely-live one.)
                    setShowListingPortal(false);
                    setResultPanel({ isVisible: true, type: 'local', title: 'Saved — Pending Verification', message: `${currentCrop} was saved. It becomes visible to buyers after a safety verification scan.` });
                    speakText('Listing saved. Verification pending.', currentLanguage);
                    return;
                }
                if (!lastScanId) {
                    // r133 honesty (#103): without a verification scan the
                    // product saves as is_active=false — the buyer CANNOT see
                    // it. Never celebrate a state the storefront does not
                    // offer. (The activation-ok path below is the only
                    // genuinely-live one.)
                    setShowListingPortal(false);
                    setResultPanel({ isVisible: true, type: 'local', title: 'Saved — Pending Verification', message: `${currentCrop} was saved. It becomes visible to buyers after a safety verification scan.` });
                    speakText('Listing saved. Verification pending.', currentLanguage);
                    return;
                }
                setShowListingPortal(false);
                setResultPanel({ isVisible: true, type: 'success', title: 'Produce Live!', message: `Successfully listed ${currentCrop}.` });
                speakText("Successfully listed", currentLanguage);
            } else {
                const err = await response.json();
                setResultPanel({ isVisible: true, type: 'error', title: 'Listing Failed', message: err.error });
            }
        } catch (e) {
            setResultPanel({ isVisible: true, type: 'error', title: 'Connection Error', message: 'Unable to reach market gateway.' });
        }
    }, [listingUnit]);

    return {
        showListingPortal, setShowListingPortal,
        listingPrice, setListingPrice,
        listingQuantity, setListingQuantity,
        listingNotes, setListingNotes,
        listingUnit, setListingUnit,
        handleListProduct
    };
}
