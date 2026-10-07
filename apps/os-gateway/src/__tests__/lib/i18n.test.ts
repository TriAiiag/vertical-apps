import { renderHook } from '@testing-library/react-hooks';
import { useTranslation } from '../lib/i18n';

// Mock the smart-farmer-systems hook so we can control the language code
jest.mock('@/components/shared/smart-farmer-systems', () => ({
  useAutoLanguage: () => ({
    langConfig: { code: 'en-US' }
  })
}));

describe('i18n useTranslation Hook', () => {
  it('should replace multiple instances of the same parameter', () => {
    const { result } = renderHook(() => useTranslation());
    // The en-US fallback for cart.min_order_voice has only one {{amount}},
    // so let's test a custom string that wasn't in the dictionary to test the raw regex engine
    const t = result.current.t;
    
    // Testing the fallback behavior where if key isn't in dictionary, it uses the key as the string
    const rawTemplate = "User {{name}} is active. Send email to {{name}}.";
    const translated = t(rawTemplate, { name: "Surekha" });
    
    expect(translated).toBe("User Surekha is active. Send email to Surekha.");
  });

  it('should correctly format the min_order_voice fallback string', () => {
    const { result } = renderHook(() => useTranslation());
    const t = result.current.t;
    const translated = t("cart.min_order_voice", { amount: 100 });
    
    expect(translated).toBe("Minimum order is ?100.");
  });
});
