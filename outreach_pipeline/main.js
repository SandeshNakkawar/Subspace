// main.js
"use strict";

// ── Load .env FIRST — before any other module reads process.env ───────────────
require("dotenv").config();

const { program } = require("commander");
const Table        = require("cli-table3");
const readline     = require("readline");

const log = require("./utils/logger");

const { findLookalikeCompanies } = require("./stages/stage1_apollo");
const { findDecisionMakers }     = require("./stages/stage2_prospeo");
const { verifyEmails }           = require("./stages/stage3_eazyreach");
const { sendOutreach }           = require("./stages/stage4_brevo");

// ── CLI definition ─────────────────────────────────────────────────────────────

program
  .name("outreach-pipeline")
  .description(
    "Automated cold-outreach pipeline:\n" +
    "  Stage 1 → Apollo.io  (find lookalike companies)\n" +
    "  Stage 2 → Prospeo    (find decision-makers & emails)\n" +
    "  Stage 3 → Pass-through (filter verified emails)\n" +
    "  Stage 4 → Brevo      (send personalised outreach)"
  )
  .version("1.0.0");

program
  .command("run")
  .description("Execute the full outreach pipeline end-to-end")
  .requiredOption("-d, --domain <domain>", "Seed domain to find lookalikes for (e.g. stripe.com)")
  .option("-l, --limit <n>",   "Max companies to discover (overrides APOLLO_MAX_COMPANIES)", parseInt)
  .option("--dry-run",         "Skip Stage 4 (do not actually send emails)")
  .option("--mock",            "Use mock API responses to avoid rate limits and api key errors")
  .action(runPipeline);

program
  .command("stage1")
  .description("Run Stage 1 only — discover lookalike companies")
  .requiredOption("-d, --domain <domain>", "Seed domain")
  .option("-l, --limit <n>", "Max companies", parseInt)
  .option("--mock", "Use mock API responses")
  .action(async ({ domain, limit, mock }) => {
    const companies = await findLookalikeCompanies(domain, limit, mock);
    _printCompaniesTable(companies);
  });

program
  .command("stage2")
  .description("Run Stages 1–2 — discover companies, find decision-makers & emails via Prospeo")
  .requiredOption("-d, --domain <domain>", "Seed domain")
  .option("-l, --limit <n>", "Max companies", parseInt)
  .option("--mock", "Use mock API responses")
  .action(async ({ domain, limit, mock }) => {
    const companies = await findLookalikeCompanies(domain, limit, mock);
    const contacts  = await findDecisionMakers(companies, mock);
    _printContactsTable(contacts);
  });

program
  .command("stage3")
  .description("Run Stages 1–3 — discover companies, find contacts, and filter verified emails")
  .requiredOption("-d, --domain <domain>", "Seed domain")
  .option("-l, --limit <n>", "Max companies", parseInt)
  .option("--mock", "Use mock API responses")
  .action(async ({ domain, limit, mock }) => {
    const companies = await findLookalikeCompanies(domain, limit, mock);
    const contacts  = await findDecisionMakers(companies, mock);
    const verified  = await verifyEmails(contacts);
    _printContactsTable(verified);
  });

program.parse();

// ── Pipeline orchestrator ─────────────────────────────────────────────────────

async function runPipeline({ domain, limit, dryRun, mock }) {
  const startTime = Date.now();

  log.info("═══════════════════════════════════════════════════════");
  log.info(" Outreach Pipeline — starting");
  log.info(`  Seed domain : ${domain}`);
  log.info(`  Dry run     : ${dryRun ? "YES (emails will NOT be sent)" : "no"}`);
  log.info(`  Mock mode   : ${mock ? "YES (using dummy API data)" : "no"}`);
  log.info("═══════════════════════════════════════════════════════");

  // ── Stage 1: Find lookalike companies ─────────────────────────────────────
  log.info("\n── Stage 1: Lookalike Company Discovery ───────────────");
  let companies;
  try {
    companies = await findLookalikeCompanies(domain, limit, mock);
  } catch (err) {
    log.error(`Stage 1 fatal: ${err.message}`);
    process.exit(1);
  }

  if (companies.length === 0) {
    log.warn("No companies found — exiting.");
    process.exit(0);
  }

  _printCompaniesTable(companies);

  // ── Stage 2: Find decision-makers ─────────────────────────────────────────
  log.info("\n── Stage 2: Decision-Maker Discovery ──────────────────");
  let contacts;
  try {
    contacts = await findDecisionMakers(companies, mock);
  } catch (err) {
    log.error(`Stage 2 fatal: ${err.message}`);
    process.exit(1);
  }

  if (contacts.length === 0) {
    log.warn("No contacts found — exiting.");
    process.exit(0);
  }

  _printContactsTable(contacts);

  // ── Stage 3: Filter verified emails ─────────────────────────────────────────
  log.info("\n── Stage 3: Filter Verified Emails ────────────────────");
  let verified;
  try {
    verified = await verifyEmails(contacts);
  } catch (err) {
    log.error(`Stage 3 fatal: ${err.message}`);
    process.exit(1);
  }

  if (verified.length === 0) {
    log.warn("No contacts passed email verification — exiting.");
    process.exit(0);
  }

  // ── Stage 4: Send outreach emails ─────────────────────────────────────────
  log.info("\n── Stage 4: Outreach Email Sending ────────────────────");
  if (dryRun) {
    log.warn("DRY RUN — skipping email send. Would have sent to:");
    verified.forEach((c) =>
      log.info(`  • ${c.fullName} <${c.workEmail}> @ ${c.companyName}`)
    );
  } else {
    log.info("\n── Safety Checkpoint ──────────────────────────────────");
    log.info(`Ready to send cold-outreach emails to ${verified.length} contact(s):`);
    verified.forEach((c) =>
      log.info(`  • ${c.fullName} <${c.workEmail}> (${c.title}) @ ${c.companyName}`)
    );
    console.log(); // Blank line
    
    const answer = await askConfirmation("Proceed with sending these emails? (y/N): ");
    if (answer !== "y" && answer !== "yes") {
      log.warn("Sending cancelled. Exiting.");
      process.exit(0);
    }
    
    try {
      await sendOutreach(verified, mock);
    } catch (err) {
      log.error(`Stage 4 fatal: ${err.message}`);
      process.exit(1);
    }
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  log.info("\n═══════════════════════════════════════════════════════");
  log.info(" Pipeline complete");
  log.info(`  Companies found    : ${companies.length}`);
  log.info(`  Contacts found     : ${contacts.length}`);
  log.info(`  Emails verified    : ${verified.length}`);
  if (!dryRun) {
    const sent = verified.filter((c) => c.emailSent).length;
    log.info(`  Emails sent        : ${sent}`);
  }
  log.info(`  Total time         : ${elapsed}s`);
  log.info("═══════════════════════════════════════════════════════\n");
}

// ── Pretty-print helpers ──────────────────────────────────────────────────────

function _printCompaniesTable(companies) {
  if (companies.length === 0) { console.log("(no companies)"); return; }

  const table = new Table({
    head: ["Domain", "Name", "Industry", "Employees", "Country"],
    style: { head: ["cyan"] },
  });

  companies.forEach((c) =>
    table.push([
      c.domain,
      c.name          ?? "—",
      c.industry      ?? "—",
      c.employeeCount ?? "—",
      c.country       ?? "—",
    ])
  );

  console.log(table.toString());
}

function _printContactsTable(contacts) {
  if (contacts.length === 0) { console.log("(no contacts)"); return; }

  const table = new Table({
    head: ["Name", "Title", "Company", "Email", "Verified"],
    style: { head: ["cyan"] },
  });

  contacts.forEach((c) =>
    table.push([
      c.fullName,
      c.title         || "—",
      c.companyName   || "—",
      c.workEmail     || "—",
      c.emailVerified ? "✓" : "—",
    ])
  );

  console.log(table.toString());
}

function askConfirmation(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase());
    });
  });
}

