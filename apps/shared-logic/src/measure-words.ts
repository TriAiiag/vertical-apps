/**
 * Telugu measure-word formatter for agricultural produce & FMCG goods.
 * (Batch 2 P0-1, Issue #103).
 *
 * Formats dyadic quarter-kilo quantities and discrete bundle/piece counts
 * into authentic Telugu market phrases (Santha / Rythu Bazar conventions):
 *
 * For kg items:
 *   0.25 -> "పావు కిలో"
 *   0.5  -> "అర కిలో"
 *   0.75 -> "750 గ్రాములు"
 *   1    -> "1 కిలో"
 *   1.25 -> "కిలో పావు"
 *   1.5  -> "కిలో సగం"
 *   1.75 -> "కిలో ముప్పావు"
 *   n>=2 -> "n కిలోలు"
 *
 * For non-kg items (bunch/bundle -> కట్ట/కట్టలు, piece -> కాయ/కాయలు, etc.):
 *   1    -> "1 కట్ట" / "1 పూస" / "1 కాయ"
 *   n    -> "n కట్టలు" / "n పూసలు" / "n కాయలు"
 */

export function formatMeasureQuantity(quantity: number, unit = 'kg'): string {
    const u = (unit ?? 'kg').toLowerCase().trim();
    const qty = Number(quantity);

    if (u === 'kg' || u === 'kilogram' || u === 'kgs') {
        if (qty === 0.25) return 'పావు కిలో';
        if (qty === 0.5) return 'అర కిలో';
        if (qty === 0.75) return '750 గ్రాములు';
        if (qty === 1) return '1 కిలో';
        if (qty === 1.25) return 'కిలో పావు';
        if (qty === 1.5) return 'కిలో సగం';
        if (qty === 1.75) return 'కిలో ముప్పావు';
        if (Number.isInteger(qty) && qty >= 2) return `${qty} కిలోలు`;
        return `${qty} కిలోలు`;
    }

    if (u === 'bunch' || u === 'bundle' || u === 'కట్ట') {
        return qty === 1 ? '1 కట్ట' : `${qty} కట్టలు`;
    }

    if (u === 'bead' || u === 'poosa' || u === 'పూస') {
        return qty === 1 ? '1 పూస' : `${qty} పూసలు`;
    }

    if (u === 'piece' || u === 'item' || u === 'కాయ' || u === 'ఒకటి') {
        return qty === 1 ? '1 కాయ' : `${qty} కాయలు`;
    }

    if (u === 'box' || u === 'డబ్బా') {
        return qty === 1 ? '1 డబ్బా' : `${qty} డబ్బాలు`;
    }

    if (u === 'liter' || u === 'l' || u === 'లీటరు') {
        if (qty === 0.25) return 'పావు లీటరు';
        if (qty === 0.5) return 'అర లీటరు';
        if (qty === 0.75) return '750 మి.లీ.';
        if (qty === 1) return '1 లీటరు';
        if (qty === 1.5) return 'లీటరు సగం';
        return `${qty} లీటర్లు`;
    }

    return `${qty} ${unit ?? ''}`.trim();
}

/**
 * Returns a bilingual format for receipts or notifications:
 * e.g. "పావు కిలో (0.25 kg)" or "1 కట్ట (1 bunch)"
 */
export function formatMeasureQuantityBilingual(quantity: number, unit = 'kg'): string {
    const telugu = formatMeasureQuantity(quantity, unit);
    return `${telugu} (${quantity} ${unit})`;
}
