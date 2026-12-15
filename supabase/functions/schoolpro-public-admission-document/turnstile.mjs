/** Fail-closed Cloudflare Turnstile verification for public admission endpoints. */
export async function verifyTurnstile({ token, secret, action, hostnames, fetchImpl = fetch }) {
  if (typeof token !== 'string' || !token || token.length > 2048 || typeof secret !== 'string' || !secret || typeof action !== 'string' || !action || !(hostnames instanceof Set) || hostnames.size === 0) return { ok: false, unavailable: false };
  let verification;
  try {
    const response = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return { ok: false, unavailable: true };
    verification = await response.json();
  } catch { return { ok: false, unavailable: true }; }
  return { ok: verification?.success === true && verification?.action === action && typeof verification?.hostname === 'string' && hostnames.has(verification.hostname.toLowerCase()), unavailable: false };
}
