// Owner email through a Cloudflare send_email binding whose destination is fixed
// in wrangler.jsonc, so the Worker can only ever write to the owner's verified address.
const clean = s => String(s).replace(/[\r\n]+/g, ' ').slice(0, 200);
export const mailReady = env => typeof env.OWNER_EMAIL?.send === 'function' && !!env.MAIL_FROM && !!env.OWNER_ADDRESS;
export async function emailOwner(env, { subject, text }) {
  const from = env.MAIL_FROM, to = env.OWNER_ADDRESS;
  const raw = [`From: 7 Mile Workbench <${clean(from)}>`, `To: ${clean(to)}`, `Subject: ${clean(subject)}`,
    `Message-ID: <${crypto.randomUUID()}@${clean(from).split('@')[1]}>`, `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', text].join('\r\n');
  const EmailMessage = await import('cloudflare:email').then(m => m.EmailMessage).catch(() => null);
  await env.OWNER_EMAIL.send(EmailMessage ? new EmailMessage(from, to, raw) : { from, to, raw });
}
