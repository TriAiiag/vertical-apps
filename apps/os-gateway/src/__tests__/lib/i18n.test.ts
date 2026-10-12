import { useTranslation } from '../../lib/i18n';

// Mock the smart-farmer-systems hook so we can control the language code.
// Because useAutoLanguage is fully replaced by a plain function, calling
// useTranslation() directly involves no live React hook dispatcher — the
// deprecated '@testing-library/react-hooks' wrapper (never installed in this
// workspace) is unnecessary for what this suite exercises: the t() engine.
jest.mock('@/components/shared/smart-farmer-systems', () => ({
  useAutoLanguage: () => ({
    langConfig: { code: 'en-US' }
  })
}));

describe('i18n useTranslation Hook', () => {
  it('should replace multiple instances of the same parameter', () => {
    const { t } = useTranslation();
    // The en-US fallback for cart.min_order_voice has only one {{amount}},
    // so let's test a custom string that wasn't in the dictionary to test the raw regex engine

    // Testing the fallback behavior where if key isn't in dictionary, it uses the key as the string
    const rawTemplate = "User {{name}} is active. Send email to {{name}}.";
    const translated = t(rawTemplate, { name: "Surekha" });

    expect(translated).toBe("User Surekha is active. Send email to Surekha.");
  });

  it('should correctly format the min_order_voice fallback string', () => {
    const { t } = useTranslation();
    const translated = t("cart.min_order_voice", { amount: 100 });

    // The dictionary entry is "Minimum order is ₹{{amount}}." — the prior
    // expectation ('?100') was a mojibake artifact of the ₹ rune, not the
    // engine's behavior.
    expect(translated).toBe("Minimum order is ₹100.");
  });

  it('should interpolate the warning template with amount and diff (retarget contract)', () => {
    const { t } = useTranslation();
    // The cart-drawer retarget feeds rupee values into paise-keyed
    // templates: MIN_ORDER_AMOUNT/100 and a /100 diff.
    const translated = t("cart.min_order_warning", { amount: 100, diff: "35" });
    expect(translated).toBe("🛒 Minimum order ₹100 — add ₹35 more to check out.");
  });
});
