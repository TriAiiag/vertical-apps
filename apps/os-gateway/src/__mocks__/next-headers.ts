// Jest mock for next/headers (server-only Next.js module)
export const cookies = jest.fn(() => ({
    get: jest.fn(),
    set: jest.fn(),
    has: jest.fn(),
}));

export const headers = jest.fn(() => ({
    get: jest.fn(),
    has: jest.fn(),
}));
