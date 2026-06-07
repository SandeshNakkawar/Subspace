# Subspace: Automated Cold-Outreach Pipeline

An automated, end-to-end cold-outreach CLI tool that goes from **one seed domain** to **personalized cold outreach emails** sent to verified decision-makers, with zero human intervention in between.

This project was built as a solution for the **Vocallabs Software Development Engineer (SDE) Take-Home Assignment**.

---

## 🚀 Overview

The pipeline takes a single input—a seed company domain (e.g., `stripe.com`)—and executes a 4-stage pipeline:

```mermaid
graph TD
    A[Seed Domain: stripe.com] --> B[Stage 1: Apollo.io]
    B -->|Finds Lookalikes| C[Stage 2: Prospeo]
    C -->|Finds Decision Makers & Emails| D[Stage 3: Pass-Through]
    D -->|De-duplicates & Filters Verified| E[Stage 4: Brevo]
    E -->|Personalized SMTP Email| F[Outreach Sent]
```

1. **Stage 1 (Apollo.io)**: Discovers lookalike companies based on the seed domain's industry, estimated size, and keywords.
2. **Stage 2 (Prospeo)**: Queries the discovered company domains to locate senior decision-makers (C-suite, VP, Director, Head) along with their LinkedIn profiles, then resolves and enriches their work emails.
3. **Stage 3 (Email Filtering & De-duplication)**: A filtering and pass-through layer that ensures only contacts with valid, verified emails are processed, and de-duplicates any repeating email addresses.
4. **Stage 4 (Brevo)**: Dynamically generates highly personalized, contextual cold-outreach emails (both HTML and plain text) and sends them automatically via Brevo's Transactional Email API.

---

## ✨ Features & Engineering Highlights

- **🔌 Fully Mockable End-to-End Pipeline**: Includes a `--mock` flag to run the entire pipeline end-to-end utilizing mock API responses. Test and demo the pipeline instantly without spending API credits or configuring API keys.
- **🛡️ Safety Checkpoint**: Before sending outreach emails in Stage 4, the CLI prompts the user with a detailed summary of the target contacts and asks for manual confirmation (`y/N`).
- **🎛️ Partial Execution**: Run individual stages independently (`stage1`, `stage2`, `stage3`) to debug or inspect intermediate outputs.
- **📋 Pretty-Printed Terminal Tables**: Automatically formats and outputs discovered companies and contacts using `cli-table3`.
- **🪵 Resilient Error Handling**:
  - Implements a retry system (`_postWithRetry`) inside Stage 2 with exponential backoff and rate limit awareness (respecting Prospeo's `retry-after` or `x-minute-reset-seconds` headers).
  - Integrates a 3,000ms delay between consecutive contact enrichment requests to safely operate within Prospeo's free tier rate limits (20 requests/minute).
  - Implements fallback logic in Stage 1 so that if the Apollo enrichment or search fails, the pipeline falls back to using the seed domain itself as the target company.
- **🛡️ Clean Architecture**: Uses structured models ([Company](outreach_pipeline/models/company.js) and [Contact](outreach_pipeline/models/contact.js)) to represent and pass data between pipeline stages.

---

## 🛠️ Project Structure

```text
Subspace/
├── SDE Assignment — Automated Outreach Pipeline - Vocallabs.pdf   # Original instructions
├── README.md                                                      # Project documentation
└── outreach_pipeline/
    ├── main.js                 # CLI Orchestrator and Commander definitions
    ├── config.js               # Lazy-loaded env configurations
    ├── .env                    # Local environment variables (git-ignored)
    ├── .env.example            # Environment variables template
    ├── package.json            # Node.js dependencies and test scripts
    ├── models/
    │   ├── company.js          # Company entity model
    │   └── contact.js          # Contact entity model
    ├── stages/
    │   ├── stage1_apollo.js    # Lookalike discovery via Apollo.io
    │   ├── stage2_prospeo.js    # Decision maker discovery & enrichment via Prospeo
    │   ├── stage3_eazyreach.js  # Verification & de-duplication pass-through
    │   └── stage4_brevo.js      # Cold outreach email delivery via Brevo
    └── utils/
        └── logger.js           # Lightweight timestamped logging helper
```

---

## ⚙️ Setup & Installation

### 1. Prerequisites
- **Node.js**: `v18.0.0` or higher.

### 2. Install Dependencies
Navigate to the `outreach_pipeline` directory and install the project dependencies:
```bash
cd outreach_pipeline
npm install
```

### 3. Environment Variables
Copy the `.env.example` file to `.env` and fill in your API credentials:
```bash
cp .env.example .env
```

| Environment Variable | Description |
|---|---|
| `APOLLO_API_KEY` | Your Apollo.io API Key. |
| `PROSPEO_API_KEY` | Your Prospeo.io API Key. |
| `BREVO_API_KEY` | Your Brevo (SMTP/Transactional) API Key. |
| `SENDER_NAME` | The name appearing in the "From" field of outreach emails. |
| `SENDER_EMAIL` | A verified sender email address inside your Brevo account. |
| `APOLLO_MAX_COMPANIES` | Max lookalike companies to search in Stage 1 (default: `15`). |
| `PROSPEO_MAX_PER_DOMAIN` | Max decision-makers to enrich per domain in Stage 2 (default: `5`). |
| `DEBUG` | Set to `true` to show verbose logs (optional). |

---

## 🚀 Usage

You can run the application using the `npm start` commands. Use `--help` to view all available commands and flags:

```bash
npm start -- --help
```

### 1. Run Pipeline in Mock Mode (Recommended for Demos)
Run the complete pipeline end-to-end using simulated API responses to avoid consuming credits:
```bash
npm start -- run --domain stripe.com --mock
```

### 2. Run Pipeline in Dry-Run Mode
Run the pipeline with live API keys, but stop before Stage 4 actually emails contacts. This allows you to verify who would receive emails:
```bash
npm start -- run --domain stripe.com --dry-run
```

### 3. Run Pipeline Live (Sends Real Emails!)
Run the full pipeline. You will be prompted at the safety checkpoint to confirm the email blast:
```bash
npm start -- run --domain stripe.com
```

### 4. Run Individual Stages
For testing, debugging, or analysis, you can execute individual stages and view their output in tables:

*   **Run Stage 1 Only (Discover companies)**:
    ```bash
    npm start -- stage1 --domain stripe.com --mock
    ```
*   **Run Stages 1 & 2 (Discover companies + find decision-makers)**:
    ```bash
    npm start -- stage2 --domain stripe.com --mock
    ```
*   **Run Stages 1–3 (Discover companies + find decision-makers + verify & de-duplicate)**:
    ```bash
    npm start -- stage3 --domain stripe.com --mock
    ```

---

## 🧪 Testing

The codebase includes targeted developer test scripts inside `package.json` to verify individual integrations.

Run them using `npm run`:
- **Test Apollo.io Integration (Stage 1)**:
  ```bash
  npm run test:stage1
  ```
- **Test Prospeo Integration (Stage 2)**:
  ```bash
  npm run test:stage2
  ```
- **Test Brevo Integration (Stage 4)**:
  ```bash
  npm run test:stage4
  ```

---

## 📋 Architectural Decisions

- **Eazyreach Pass-through (Stage 3)**:
  While the initial spec mentioned using Eazyreach for Stage 3 email verification, Prospeo's `/enrich-person` endpoint natively provides direct, pre-verified email statuses (`valid`, `risky`, `invalid`). To minimize API dependency bloat, reduce network latency, and conserve student/free credits, **Stage 3 acts as a filtering and de-duplication layer** for the emails fetched via Prospeo.
- **Lazy Environment Loading**:
  To allow CLI commands like `--help` to run without throwing errors in environments where `.env` is not yet defined, the configuration properties are loaded using lazy getters. Validation only triggers when a stage actually attempts to request the value of an API key.
