// Outgoing e-mail (confirming an address, password resets). With SMTP_* set it sends real mail; without it,
// the link is printed in the server log so the flow still works while developing. Under tests the messages
// are kept in `outbox` instead.
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { escapeHtml } from './util.js';
import { countOf, tr } from './i18n.js';

let transport = null;

// Messages that were not sent because SMTP is off, newest last. Only filled while testing.
export const outbox = [];

export const mailEnabled = () => Boolean(config.smtp.host && config.smtp.from);

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transport;
}

function layout({ title, intro, lines = [], actionLabel, actionUrl, outro, unsubscribeUrl = '', lang = 'en' }) {
  const name = escapeHtml(config.siteName);
  const rtl = lang === 'ar';
  return `<!doctype html>
<html lang="${rtl ? 'ar' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}"><body style="margin:0;padding:0;background:#0B0B0C;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0B0B0C;padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;border:1px solid rgba(237,235,230,0.18);border-radius:24px;background:#141415;">
        <tr><td style="padding:36px 36px 8px;font-family:Helvetica,Arial,sans-serif;font-weight:700;letter-spacing:0.14em;font-size:18px;color:#EDEBE6;">${name}</td></tr>
        <tr><td style="padding:16px 36px 0;font-family:Helvetica,Arial,sans-serif;font-size:26px;line-height:1.2;color:#EDEBE6;">${escapeHtml(title)}</td></tr>
        <tr><td style="padding:16px 36px 0;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#BEBCB6;">${escapeHtml(intro)}</td></tr>
        ${lines.map((line) => `<tr><td style="padding:10px 36px 0;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#EDEBE6;">&#8226;&nbsp; ${escapeHtml(line)}</td></tr>`).join('')}
        <tr><td style="padding:28px 36px 8px;">
          <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#EDEBE6;color:#0B0B0C;font-family:Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;letter-spacing:0.04em;text-decoration:none;">${escapeHtml(actionLabel)}</a>
        </td></tr>
        <tr><td style="padding:20px 36px 36px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#9C9A94;">${escapeHtml(outro)}${unsubscribeUrl
          ? ` <a href="${escapeHtml(unsubscribeUrl)}" style="color:#BEBCB6;">${escapeHtml(tr(lang, 'Unsubscribe'))}</a>`
          : `<br><br><span style="word-break:break-all;">${escapeHtml(actionUrl)}</span>`}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

async function deliver({ to, subject, title, intro, lines = [], actionLabel, link, outro, logLabel, unsubscribeUrl = '', lang = 'en' }) {
  const list = lines.length ? `${lines.map((l) => `- ${l}`).join('\n')}\n\n` : '';
  const text = `${subject}\n\n${intro}\n\n${list}${link}\n\n${outro}${unsubscribeUrl ? `\n${tr(lang, 'Unsubscribe')}: ${unsubscribeUrl}` : ''}\n`;
  if (!mailEnabled()) {
    if (process.env.NODE_ENV === 'test') outbox.push({ to, subject, link, lines, unsubscribeUrl });
    else console.log(`\n[mail] SMTP is not configured. ${logLabel} for ${to}:\n${link}\n`);
    return { delivered: false };
  }
  await getTransport().sendMail({
    from: config.smtp.from,
    to,
    subject,
    text,
    html: layout({ title, intro, lines, actionLabel, actionUrl: link, outro, unsubscribeUrl, lang }),
    ...(unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` } } : {}),
  });
  return { delivered: true };
}

// Each e-mail is written in the language the person reads the site in.
const langOf = (user) => (user.lang === 'ar' ? 'ar' : 'en');

export function sendPasswordReset(user, link) {
  const lang = langOf(user);
  const v = { site: config.siteName, name: user.display_name, user: user.username };
  return deliver({
    lang,
    to: user.email,
    subject: tr(lang, 'Reset your {site} password', v),
    title: tr(lang, 'Reset your password'),
    intro: tr(lang, 'Hi {name}, someone asked to reset the password for @{user}. If it was you, choose a new password with the button below. The link works for one hour.', v),
    actionLabel: tr(lang, 'Choose a new password'),
    link,
    outro: tr(lang, 'If you did not ask for this, you can ignore this e-mail. Your password stays the same.'),
    logLabel: 'Password reset link',
  });
}

export function sendEmailConfirmation(user, link) {
  const lang = langOf(user);
  const v = { site: config.siteName, name: user.display_name, user: user.username };
  return deliver({
    lang,
    to: user.email,
    subject: tr(lang, 'Confirm your e-mail for {site}', v),
    title: tr(lang, 'Confirm your e-mail'),
    intro: tr(lang, 'Hi {name}, confirm that this address belongs to @{user}. Once you do, your works show in Explore and you can appreciate and follow. The link works for three days.', v),
    actionLabel: tr(lang, 'Confirm my e-mail'),
    link,
    outro: tr(lang, 'If you did not make an account on {site}, ignore this e-mail and nothing happens.', v),
    logLabel: 'E-mail confirmation link',
  });
}

const names = (list, more, lang = 'en') => {
  if (!list.length) return '';
  const and = lang === 'ar' ? ' و' : ' and ';
  const comma = lang === 'ar' ? '، ' : ', ';
  const extra = more - list.length;
  if (extra > 0) return lang === 'ar' ? `${list.join(comma)}${and}${countOf(lang, extra, 'other', 'others')}` : `${list.join(', ')} and ${extra} more`;
  return list.length > 1 ? `${list.slice(0, -1).join(comma)}${and}${list[list.length - 1]}` : list[0];
};

// The weekly summary: who followed, which works were appreciated. Sent only when something happened.
export function sendDigest(user, summary, { link, unsubscribeUrl }) {
  const lang = langOf(user);
  const parts = [];
  if (summary.followers) parts.push(countOf(lang, summary.followers, 'follower', 'followers').replace(/followers?$/, (w) => `new ${w}`));
  if (summary.appreciations) parts.push(countOf(lang, summary.appreciations, 'appreciation', 'appreciations'));
  const lines = [];
  if (summary.followers) lines.push(tr(lang, '{names} started following you.', { names: names(summary.followerNames, summary.followers, lang) }));
  if (summary.appreciations) {
    const works = names(summary.works.map((t) => (lang === 'ar' ? `«${t}»` : `“${t}”`)), summary.workCount, lang);
    lines.push(tr(lang, 'People appreciated {works}.', { works }));
  }
  return deliver({
    lang,
    to: user.email,
    subject: tr(lang, 'Your week on {site}: {parts}', { site: config.siteName, parts: parts.join(lang === 'ar' ? '، ' : ', ') }),
    title: tr(lang, 'Your week'),
    intro: tr(lang, 'Hi {name}, here is what happened around your work since we last wrote.', { name: user.display_name }),
    lines,
    actionLabel: tr(lang, 'See everything'),
    link,
    outro: tr(lang, 'You get this at most once a week, and only when something happened.'),
    logLabel: 'Weekly summary',
    unsubscribeUrl,
  });
}
