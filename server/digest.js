// The weekly e-mail. Once an hour the server looks for people with unread notifications (see
// repo.digestCandidates for the rule) and sends each one short summary. Without SMTP it does nothing.
import { config } from './config.js';
import { mailEnabled, sendDigest } from './mail.js';

export async function runDigest(repo, at = Date.now()) {
  let sent = 0;
  for (const user of repo.digestCandidates(config.verifyEmail, at)) {
    const summary = repo.digestSummary(user);
    if (!summary.followers && !summary.appreciations) {
      repo.markDigestSent(user.id, at);
      continue;
    }
    try {
      await sendDigest(user, summary, {
        link: `${config.publicUrl}/notifications`,
        unsubscribeUrl: `${config.publicUrl}/unsubscribe?token=${repo.emailToken(user)}`,
      });
      repo.markDigestSent(user.id, at);
      sent += 1;
    } catch (err) {
      console.error(`[mail] weekly summary for @${user.username} failed:`, err.message);
    }
  }
  return sent;
}

export function startDigest(repo) {
  if (!mailEnabled()) return null;
  const tick = () => runDigest(repo).catch((err) => console.error('[digest]', err.message));
  const first = setTimeout(tick, 60 * 1000);
  const timer = setInterval(tick, 3600 * 1000);
  first.unref();
  timer.unref();
  return timer;
}
