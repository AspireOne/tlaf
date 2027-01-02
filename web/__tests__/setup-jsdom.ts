import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, expect, vi } from "vitest";

import { apiMockServer } from "@/test/api-mock-server";

// Waits end as soon as their condition holds. The default second is too short on a busy machine.
configure({ asyncUtilTimeout: 5000 });

/** Requests of the current test that no handler answered. */
const unhandledRequests: string[] = [];

// Listen before any test file loads: openapi-fetch keeps the `fetch` it finds at client creation.
apiMockServer.listen({
  onUnhandledFrame: async ({ frame }) => {
    const message = await frame.getUnhandledMessage();
    unhandledRequests.push(message);
    // Only throwing keeps the request from reaching a real server; `defaults.error()` just logs.
    throw new Error(message);
  },
});

// jsdom has no layout, so there is nothing to scroll.
Element.prototype.scrollIntoView = () => undefined;
window.scrollTo = () => undefined;

// Nor does anything ever change its size.
window.ResizeObserver = class {
  observe = () => undefined;
  unobserve = () => undefined;
  disconnect = () => undefined;
};

// jsdom has no layout and no matchMedia. Nothing matches, so components take their narrow form;
// a test of the wide one stubs its own.
window.matchMedia = (query) =>
  Object.assign(new EventTarget(), {
    media: query,
    matches: false,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
  }) as MediaQueryList;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  apiMockServer.resetHandlers();
  // The component only sees a failed query, so the test has to fail here.
  expect(unhandledRequests.splice(0)).toEqual([]);
});

afterAll(() => apiMockServer.close());
