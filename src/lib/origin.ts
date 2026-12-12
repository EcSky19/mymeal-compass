/**
 * The public origin (https://your-domain) for building redirects.
 * Behind Nginx in Docker, request.url is the container's own address (http://0.0.0.0:3000),
 * so it must never be used for a redirect the browser follows.
 * Order: SITE_URL, then the forwarded headers Nginx sets, then the request URL (local development).
 */
export function publicOrigin(headers: Headers, requestUrl: string): string {
  const site = process.env.SITE_URL?.trim();
  if (site) {
    try {
      return new URL(site).origin;
    } catch {
      // fall through to headers
    }
  }
  const host = headers.get("x-forwarded-host")?.split(",")[0].trim() || headers.get("host")?.trim();
  if (host && !/^(0\.0\.0\.0|\[::\])(:\d+)?$/.test(host)) {
    const proto = headers.get("x-forwarded-proto")?.split(",")[0].trim() || new URL(requestUrl).protocol.replace(":", "");
    return `${proto}://${host}`;
  }
  return new URL(requestUrl).origin;
}
