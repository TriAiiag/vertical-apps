// Jest setup: ensure CI provides NOTARY_HMAC_SECRET for deterministic property tests
beforeAll(() => {
  if (process.env.CI && !process.env.NOTARY_HMAC_SECRET) {
    throw new Error('CI must set NOTARY_HMAC_SECRET for deterministic notary tests');
  }
});
