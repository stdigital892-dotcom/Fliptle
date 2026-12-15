"use strict";

// Payment confirmation email: sent once per successfully verified Razorpay
// payment, from whichever of verifyPayment / razorpayWebhook actually
// extends subscriptions/{email}.expiresAt first (see subscription.js —
// applyPayment's `applied` flag is the idempotency signal both callers gate
// this send on, so a duplicate webhook delivery or the other code path
// racing the same payment id never sends a second email).
//
// Copy rule: this confirms an already-completed payment — never "Buy" or
// "Purchase" wording.

const DAY_MS = 24 * 60 * 60 * 1000;
const SUBJECT = "Your Rescue plan is active";

/** 2026-10-05T05:00:00Z -> "5 Oct 2026" in IST (Asia/Kolkata, +05:30). */
function formatIstDate(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + 5.5 * 60 * 60 * 1000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.getUTCDate() + " " + months[d.getUTCMonth()] + " " + d.getUTCFullYear();
}

/**
 * 99 + "INR" -> "₹99"; 3.99 + "USD" -> "$3.99"; falls back to
 * "<currency> <amount>" for any other currency.
 */
function formatAmount(amountRupees, currency) {
  const amount = Number(amountRupees);
  const text = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  const cur = (currency || "INR").toUpperCase();
  if (cur === "INR") return "₹" + text;
  if (cur === "USD") return "$" + text;
  return cur + " " + text;
}

function buildHtml({ planName, amountRupees, currency, expiresAtMs }) {
  const plan = planName || "Rescue";
  const amountText = formatAmount(amountRupees, currency);
  const dateText = formatIstDate(expiresAtMs);
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;background:#060608;font-family:Arial,Helvetica,sans-serif;color:#f5f5f7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#060608;padding:32px 0;">
      <tr><td align="center">
        <table role="presentation" width="100%" style="max-width:520px;background:#0c0c11;border:1px solid #1c1c22;border-radius:16px;padding:36px;">
          <tr><td>
            <div style="font-size:26px;font-weight:800;letter-spacing:2px;color:#ffffff;">RESCUE<span style="color:#FF2233;">.</span></div>
            <h1 style="font-size:24px;line-height:1.25;margin:22px 0 10px;color:#ffffff;">Your ${plan} plan is active.</h1>
            <p style="font-size:15px;line-height:1.6;color:#c9c9d2;margin:0 0 24px;">
              ${amountText} received. Your ${plan} plan is active${dateText ? ` until ${dateText}` : ""}.
            </p>
            <p style="font-size:15px;line-height:1.6;color:#f5f5f7;margin:0 0 24px;font-weight:700;">
              Open the Rescue app to continue.
            </p>
            <hr style="border:none;border-top:1px solid #1c1c22;margin:28px 0;" />
            <p style="font-size:12px;color:#6c6c78;margin:0;">
              You're receiving this because a payment on your Rescue account was confirmed.
              Questions? Just reply to this email.
            </p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

function buildText({ planName, amountRupees, currency, expiresAtMs }) {
  const plan = planName || "Rescue";
  const amountText = formatAmount(amountRupees, currency);
  const dateText = formatIstDate(expiresAtMs);
  return [
    `Your ${plan} plan is active.`,
    "",
    `${amountText} received. Your ${plan} plan is active${dateText ? ` until ${dateText}` : ""}.`,
    "",
    "Open the Rescue app to continue.",
    "",
    "You're receiving this because a payment on your Rescue account was confirmed.",
    "Questions? Just reply to this email.",
  ].join("\n");
}

module.exports = { SUBJECT, DAY_MS, formatIstDate, formatAmount, buildHtml, buildText };
