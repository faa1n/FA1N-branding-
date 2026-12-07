// Is this an address a real person keeps? Three checks before an account is made with it:
//   1. a common typo of a big provider ("gmial.com") gets a "did you mean" instead of an account nobody can confirm;
//   2. throwaway inboxes (mailinator and friends) are refused, since they are used to make spam accounts;
//   3. the domain must be able to receive mail at all (an MX record, or the address record mail falls back to).
// The confirmation link (or Google) is still what proves the address is theirs; this only stops the obvious junk
// before anyone waits for a link that can never arrive.
import dns from 'node:dns/promises';
import { config } from './config.js';

const TYPOS = {
  'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmaill.com': 'gmail.com',
  'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.con': 'gmail.com', 'gnail.com': 'gmail.com',
  'gmai.com': 'gmail.com', 'gmali.com': 'gmail.com', 'gmail.om': 'gmail.com', 'gmil.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.co': 'hotmail.com',
  'hotmail.con': 'hotmail.com', 'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.co': 'outlook.com',
  'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com', 'icoud.com': 'icloud.com', 'icloud.con': 'icloud.com',
};

const DISPOSABLE = new Set([
  '10minutemail.com', '10minutemail.net', '20minutemail.com', '33mail.com', 'anonaddy.me', 'burnermail.io',
  'discard.email', 'dispostable.com', 'dropmail.me', 'emailondeck.com', 'fakeinbox.com', 'fakemail.net',
  'getairmail.com', 'getnada.com', 'guerrillamail.biz', 'guerrillamail.com', 'guerrillamail.de', 'guerrillamail.info',
  'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com', 'harakirimail.com', 'inboxkitten.com',
  'incognitomail.org', 'jetable.org', 'mail.tm', 'mailcatch.com', 'maildrop.cc', 'mailinator.com', 'mailinator.net',
  'mailnesia.com', 'mailpoof.com', 'mailsac.com', 'mintemail.com', 'moakt.com', 'mohmal.com', 'mytemp.email',
  'nada.email', 'sharklasers.com', 'spamgourmet.com', 'temp-mail.io', 'temp-mail.org', 'tempail.com', 'tempmail.com',
  'tempmail.dev', 'tempmail.net', 'tempmailo.com', 'tempr.email', 'throwawaymail.com', 'tmpmail.net', 'tmpmail.org',
  'trashmail.com', 'trashmail.de', 'trashmail.net', 'yopmail.com', 'yopmail.fr', 'yopmail.net', 'emailfake.com',
  'grr.la', 'pokemail.net', 'spam4.me', 'mailtemp.net', 'luxusmail.org', 'tempinbox.com', 'minuteinbox.com',
]);

// Lookups go through here so tests can answer without the network.
export const emailDns = {
  resolveMx: (domain) => dns.resolveMx(domain),
  resolveAddress: async (domain) => {
    const found = await Promise.allSettled([dns.resolve4(domain), dns.resolve6(domain)]);
    return found.some((r) => r.status === 'fulfilled' && r.value.length);
  },
};

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), ms))]);

// Results per domain for an hour, so a busy sign-up page does not ask DNS the same thing again and again.
const cache = new Map();

async function canReceiveMail(domain) {
  const hit = cache.get(domain);
  if (hit && hit.until > Date.now()) return hit.ok;
  let ok = true;
  try {
    const mx = await withTimeout(emailDns.resolveMx(domain), 4000);
    // A "null MX" (one record pointing at ".") is a domain saying outright that it takes no mail.
    ok = mx.some((r) => r.exchange && r.exchange !== '.');
  } catch (err) {
    if (err.code === 'ENOTFOUND') {
      // The domain does not exist at all.
      ok = false;
    } else if (err.code === 'ENODATA') {
      // No MX: mail goes to the domain's own address, if it has one.
      try {
        ok = await withTimeout(emailDns.resolveAddress(domain), 4000);
      } catch {
        ok = true;
      }
    } else {
      // DNS is slow or down: never turn a real person away for that.
      return true;
    }
  }
  if (cache.size > 5000) cache.clear();
  cache.set(domain, { ok, until: Date.now() + 3600 * 1000 });
  return ok;
}

// Returns null when the address looks fine, or a message for the e-mail field.
export async function checkEmailAddress(email) {
  const domain = email.slice(email.lastIndexOf('@') + 1);
  if (TYPOS[domain]) return `Did you mean ${email.slice(0, email.lastIndexOf('@'))}@${TYPOS[domain]}?`;
  if (DISPOSABLE.has(domain) || [...DISPOSABLE].some((d) => domain.endsWith(`.${d}`))) {
    return 'Use an e-mail you keep. Throwaway inboxes are not accepted.';
  }
  if (config.checkEmailDomains && !(await canReceiveMail(domain))) {
    return 'That address cannot receive e-mail. Check it for a typo.';
  }
  return null;
}

export const forgetEmailChecks = () => cache.clear();
