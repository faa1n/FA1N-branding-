// Outgoing e-mail (password resets). With SMTP_* set it sends real mail; without it, the message
// is printed in the server log so the flow still works while developing.
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { escapeHtml } from './util.js';

let transport = null;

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

function layout({ title, intro, actionLabel, actionUrl, outro }) {
  const name = escapeHtml(config.siteName);
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#0B0B0C;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0B0B0C;padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;border:1px solid rgba(237,235,230,0.18);border-radius:24px;background:#141415;">
        <tr><td style="padding:36px 36px 8px;font-family:Helvetica,Arial,sans-serif;font-weight:700;letter-spacing:0.14em;font-size:18px;color:#EDEBE6;">${name}</td></tr>
        <tr><td style="padding:16px 36px 0;font-family:Helvetica,Arial,sans-serif;font-size:26px;line-height:1.2;color:#EDEBE6;">${escapeHtml(title)}</td></tr>
        <tr><td style="padding:16px 36px 0;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#BEBCB6;">${escapeHtml(intro)}</td></tr>
        <tr><td style="padding:28px 36px 8px;">
          <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#EDEBE6;color:#0B0B0C;font-family:Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;letter-spacing:0.04em;text-decoration:none;">${escapeHtml(actionLabel)}</a>
        </td></tr>
        <tr><td style="padding:20px 36px 36px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#9C9A94;">${escapeHtml(outro)}<br><br><span style="word-break:break-all;">${escapeHtml(actionUrl)}</span></td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export async function sendPasswordReset(user, link) {
  const subject = `Reset your ${config.siteName} password`;
  const intro = `Hi ${user.display_name}, someone asked to reset the password for @${user.username}. If it was you, choose a new password with the button below. The link works for one hour.`;
  const outro = 'If you did not ask for this, you can ignore this e-mail. Your password stays the same.';
  const text = `${subject}\n\n${intro}\n\n${link}\n\n${outro}\n`;

  if (!mailEnabled()) {
    console.log(`\n[mail] SMTP is not configured. Password reset link for ${user.email}:\n${link}\n`);
    return { delivered: false };
  }
  await getTransport().sendMail({
    from: config.smtp.from,
    to: user.email,
    subject,
    text,
    html: layout({ title: 'Reset your password', intro, actionLabel: 'Choose a new password', actionUrl: link, outro }),
  });
  return { delivered: true };
}
