// stages/stage4_brevo.js
"use strict";

const https  = require("https");
const config = require("../config");
const log    = require("../utils/logger");

// ── Email template ────────────────────────────────────────────────────────────

/**
 * Builds a personalised plain-text cold-outreach email.
 *
 * @param {import('../models/contact').Contact} contact
 * @returns {{ subject: string, textContent: string, htmlContent: string }}
 */
function _buildEmail(contact) {
  const firstName    = contact.firstName || contact.fullName.split(" ")[0] || "there";
  const companyName  = contact.companyName || "your company";

  const subject = `Quick question about ${companyName}'s growth`;

  const textContent = [
    `Hi ${firstName},`,
    "",
    `I came across ${companyName} and was genuinely impressed by what you're building. I'm reaching out because I think there's a meaningful overlap between what we do and where ${companyName} is headed.`,
    "",
    `We help companies like yours build custom outbound systems to automate lead generation and cold outreach, helping teams save 20+ hours a week while improving meeting booking rates. Given your role as ${contact.title || "a leader"} at ${companyName}, I'd love to share a few ideas that could directly impact your pipeline.`,
    "",
    "Would you be open to a 15-minute call this week or next? I promise to make it worth your time.",
    "",
    `Best,`,
    config.SENDER_NAME,
  ].join("\n");

  const htmlContent = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:Arial,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px">
  <p>Hi ${firstName},</p>

  <p>I came across <strong>${companyName}</strong> and was genuinely impressed by what you're building. I'm reaching out because I think there's a meaningful overlap between what we do and where ${companyName} is headed.</p>

  <p>We help companies like yours build custom outbound systems to automate lead generation and cold outreach, helping teams save 20+ hours a week while improving meeting booking rates. Given your role as <strong>${contact.title || "a leader"}</strong> at ${companyName}, I'd love to share a few ideas that could directly impact your pipeline.</p>

  <p>Would you be open to a 15-minute call this week or next? I promise to make it worth your time.</p>

  <p>Best,<br><strong>${config.SENDER_NAME}</strong></p>
</body>
</html>`.trim();

  return { subject, textContent, htmlContent };
}

// ── Stage 4 main function ─────────────────────────────────────────────────────

/**
 * Brevo (formerly Sendinblue) Transactional Email API
 * Docs: https://developers.brevo.com/reference/sendtransacemail
 *
 * Sends a personalised cold-outreach email to each verified contact.
 * Mutates contact in-place: sets emailSent, brevoMessageId, sendError.
 *
 * @param {import('../models/contact').Contact[]} contacts
 * @returns {Promise<import('../models/contact').Contact[]>}
 */
async function sendOutreach(contacts, mock) {
  log.info(`[Stage 4] Sending outreach emails to ${contacts.length} contact(s) via Brevo`);

  for (const contact of contacts) {
    if (!contact.workEmail) {
      log.warn(`[Stage 4] Skipping ${contact.fullName} — no verified email`);
      continue;
    }

    try {
      const { subject, textContent, htmlContent } = _buildEmail(contact);

      let response;
      if (mock) {
        log.info(`[Stage 4] [MOCK] Sending cold-outreach email to ${contact.workEmail}`);
        // Simulate network delay
        await new Promise((resolve) => setTimeout(resolve, 300));
        response = { messageId: `mock-msg-${Math.floor(Math.random() * 1000000)}` };
      } else {
        const payload = JSON.stringify({
          sender: {
            name:  config.SENDER_NAME,
            email: config.SENDER_EMAIL,
          },
          to: [
            {
              email: contact.workEmail,
              name:  contact.fullName || contact.workEmail,
            },
          ],
          subject,
          textContent,
          htmlContent,
        });

        response = await _post("/v3/smtp/email", payload);
      }

      contact.emailSent      = true;
      contact.brevoMessageId = response.messageId ?? response.message_id ?? null;

      log.info(
        `[Stage 4] ${mock ? "[MOCK] " : ""}✓ Sent to ${contact.workEmail} (messageId: ${contact.brevoMessageId})`
      );
    } catch (err) {
      contact.emailSent  = false;
      contact.sendError  = err.message;
      log.error(`[Stage 4] ✗ Failed to send to ${contact.workEmail}: ${err.message}`);
    }
  }

  const sentCount   = contacts.filter((c) => c.emailSent).length;
  const failedCount = contacts.filter((c) => !c.emailSent && c.workEmail).length;
  log.info(`[Stage 4] Done — ${sentCount} sent, ${failedCount} failed`);

  return contacts;
}

// ── Internal HTTP helper ──────────────────────────────────────────────────────

function _post(path, body) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: "api.brevo.com",
      port:     443,
      path,
      method:   "POST",
      headers: {
        "Content-Type":   "application/json",
        "api-key":        config.BREVO_API_KEY,
        "Content-Length": Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(data));
          } catch {
            // Brevo returns 201 with no body on success — treat as ok
            resolve({ messageId: null });
          }
        } else {
          reject(
            new Error(
              `Brevo: HTTP ${res.statusCode} — ${data.slice(0, 300)}`
            )
          );
        }
      });
    });

    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

module.exports = { sendOutreach };
