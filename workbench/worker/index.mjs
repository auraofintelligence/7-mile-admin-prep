// 7 Mile Workbench Worker: static pages from public/, private API under /api/.
import { ApiError, json } from './shared.mjs';
import { identityFor, authRoutes } from './auth.mjs';
import { workRoutes } from './work.mjs';
import { alertRoutes, runWeekly } from './alerts.mjs';

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const harden = res => {
  const out = new Response(res.body, res);
  out.headers.set('Content-Security-Policy', CSP);
  out.headers.set('X-Frame-Options', 'DENY');
  out.headers.set('Referrer-Policy', 'no-referrer');
  out.headers.set('X-Content-Type-Options', 'nosniff');
  out.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  out.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return out;
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    try {
      if (path.startsWith('/api/')) {
        if (!env.DB) return harden(json({ error: 'The database is not connected yet.', code: 'no_database' }, 503));
        // Writes must come from this site's own pages.
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          const origin = req.headers.get('origin');
          if (origin && origin !== url.origin) return harden(json({ error: 'Cross-site request refused.', code: 'bad_origin' }, 403));
        }
        const me = await identityFor(req, env);
        const res = (await alertRoutes(req, env, path, me)) || (await authRoutes(req, env, path, me)) || (await workRoutes(req, env, path, me));
        return harden(res || json({ error: 'Not found.', code: 'not_found' }, 404));
      }
      return harden(await env.ASSETS.fetch(req));
    } catch (e) {
      if (e instanceof ApiError) return harden(json({ error: e.message, code: e.code }, e.status));
      console.error(e);
      return harden(json({ error: 'Something went wrong. Nothing was changed.', code: 'server_error' }, 500));
    }
  },
  // Weekly grants watch (cron in wrangler.jsonc).
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runWeekly(env).then(r => console.log('grants watch', JSON.stringify(r))).catch(e => console.error('grants watch failed', e)));
  }
};
