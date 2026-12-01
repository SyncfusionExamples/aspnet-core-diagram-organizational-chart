/**
 * Optional Cloudflare Worker that publishes the app under a sub-path of an existing site,
 * e.g. https://www.example.com/aspnet-core-diagram-organizational-chart/*  ->  origin.
 *
 * The ASP.NET Core app itself cannot run inside a Worker; it runs on the Linux origin
 * (App Service / container) and the Worker only forwards requests to it.
 *
 * Settings (wrangler.toml [vars]):
 *   ORIGIN      https://your-origin.example.net   (Google LB frontend or App Service host)
 *   BASE_PATH   /aspnet-core-diagram-organizational-chart
 */
export default {
  async fetch(request, env) {
    const basePath = (env.BASE_PATH || '').replace(/\/+$/, '');
    const url = new URL(request.url);

    if (basePath && url.pathname === basePath) {
      url.pathname = basePath + '/';
      return Response.redirect(url.toString(), 301);
    }
    if (basePath && !url.pathname.startsWith(basePath + '/')) {
      return new Response('Not found', { status: 404 });
    }

    // The prefix is kept on the path; the app also accepts it stripped.
    const origin = new URL(env.ORIGIN);
    const target = new URL(url.pathname + url.search, origin);

    const headers = new Headers(request.headers);
    headers.set('X-Forwarded-Host', url.host);
    headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));
    headers.set('X-Forwarded-Prefix', basePath);
    const clientIp = request.headers.get('CF-Connecting-IP');
    if (clientIp) {
      headers.set('X-Forwarded-For', clientIp);
    }

    return fetch(new Request(target, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual'
    }));
  }
};
