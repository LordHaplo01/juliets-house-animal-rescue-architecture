/**
 * The __Host- prefix makes the browser refuse a cookie that is not Secure, or
 * that another address on the same domain tries to set. Chrome and Edge treat
 * http://localhost as secure, so this also works in local development.
 */
const protectedCookie = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const;

export const sessionCookie = { name: '__Host-session', options: protectedCookie };

/** One-time sign-in values. Kept for ten minutes at most. */
export const attemptCookie = { name: '__Host-sign-in', options: { ...protectedCookie, maxAge: 600 } };

/** Carries a reference code to the next page without putting it in the address. */
export const referenceCookie = { name: '__Host-reference', options: { ...protectedCookie, maxAge: 600 } };
