export const captureException = jest.fn();
export const captureMessage = jest.fn();
export const init = jest.fn();
export const setUser = jest.fn();
export const setTag = jest.fn();
export const setContext = jest.fn();
export const withScope = jest.fn((cb: any) => cb({ setTag, setContext, setUser, setExtra: jest.fn() }));

const sentryMock = {
  captureException,
  captureMessage,
  init,
  setUser,
  setTag,
  setContext,
  withScope,
};

export default sentryMock;
