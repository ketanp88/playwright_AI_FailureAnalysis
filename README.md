# Playwright AI Failure Analysis

Automatically analyze failed Playwright test cases using **Azure OpenAI**, overlay **visual highlights** on failure screenshots, and deliver actionable insights to your team via **Microsoft Teams** — all triggered at the end of each test run with zero manual triage.

When a test fails, this framework collects execution logs and screenshots, sends them to a vision-capable AI model, parses structured analysis (failed step, root cause, suggestions, highlight coordinates), and posts a rich Adaptive Card to Teams.

---

## Table of Contents

- [Features](#features)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
- [Configuration](#configuration)
- [Project Structure](#project-structure)
- [AI Agent Prompt](#ai-agent-prompt)
- [Teams Notification](#teams-notification)
- [Running Tests](#running-tests)
- [CI/CD](#cicd)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [License](#license)

---

## Features

- **Automatic failure capture** — Playwright captures screenshots on failure and writes JUnit XML with full execution logs.
- **AI-powered root cause analysis** — Sends logs + screenshot to Azure OpenAI and receives structured JSON analysis.
- **Visual failure highlights** — AI returns bounding box coordinates; [Sharp](https://sharp.pixelplumbing.com/) overlays red boxes on the screenshot.
- **Microsoft Teams integration** — Adaptive Cards with run summary, per-test analysis, and embedded highlighted screenshots.
- **External agent prompt** — AI instructions live in `agents/automation-agent.md` and are easy to tune without code changes.
- **Graceful fallback** — If AI analysis fails for a test, the reporter still sends Teams notification with log summary and original screenshot.
- **Toggle AI on/off** — Enable or disable AI analysis via `ExecutionSettings.json`.

---

## How It Works

1. Playwright executes tests with `screenshot: 'only-on-failure'`.
2. Reporters write:
   - HTML report → `ExecutionResult/`
   - JUnit XML → `TestExecutionXML/TestExecutionResult.xml`
3. Custom `EmailReporter` runs on suite end (`onEnd`).
4. If failures exist and Teams notification is enabled:
   - Parse JUnit XML for failed tests, logs, and screenshot attachment paths.
   - For each failure (when `PerformAIAnalysis` is `true`):
     - Build AI payload (test name, failure summary, logs, screenshot).
     - Load prompt from `agents/automation-agent.md` with runtime placeholders.
     - Call Azure OpenAI Responses API (text + image).
     - Parse JSON response (`failedStep`, `rootCause`, `suggestion`, `highlights`).
     - Draw highlight overlays on the screenshot.
   - Send Microsoft Teams Adaptive Card with analysis and images.

---

## Architecture

```mermaid
flowchart TD
    A[Playwright Test Run] --> B[JUnit XML Report]
    A --> C[Failure Screenshots]
    B --> D[EmailReporter onEnd]
    D --> E{Failures?}
    E -->|No| F[Skip notification]
    E -->|Yes| G[extractPlaywrightResults]
    G --> H{PerformAIAnalysis?}
    H -->|No| I[Log summary only]
    H -->|Yes| J[buildAIPayload]
    J --> K[loadAutomationAgentPrompt]
    K --> L[callAzureAI]
    C --> L
    L --> M[parseAIResponse]
    M --> N[resolveScreenshotWithHighlights]
    N --> O[SendTeamsNotifications]
    I --> O
    O --> P[Microsoft Teams Channel]
```

### Key components

| Component | File | Responsibility |
|-----------|------|----------------|
| Custom reporter | `utilities/EmailReporter.ts` | Orchestrates post-run analysis and Teams delivery |
| XML parser | `utilities/ReadTestExecutionResultxml.ts` | Extracts failed tests, logs, screenshots from JUnit XML |
| AI client | `utilities/aiUtility.ts` | Builds prompt, calls Azure OpenAI, parses JSON response |
| Agent prompt | `agents/automation-agent.md` | Reusable AI instructions and output schema |
| Image overlay | `utilities/ImageUtility.ts` | Draws highlight boxes using Sharp + SVG |
| Teams notifier | `utilities/SendTeamsNotification.ts` | Builds and sends Adaptive Cards |

---

## Prerequisites

- **Node.js** 18+ (LTS recommended)
- **npm**
- **Playwright** browsers (`npx playwright install`)
- **Azure OpenAI** resource with a vision-capable model deployed (e.g. GPT-4o, GPT-4.1, or compatible model supporting the [Responses API](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/responses))
- **Microsoft Teams Incoming Webhook** URL for your target channel

---

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/ketanp88/playwright_AI_FailureAnalysis.git
cd playwright_AI_FailureAnalysis
```

### 2. Install dependencies

```bash
npm install
npx playwright install
```

### 3. Configure settings

Update the JSON configuration files described in [Configuration](#configuration).

> **Security:** Do not commit API keys or webhook URLs to source control. Use environment-specific config files or secrets in CI.

### 4. Run tests

```bash
npx playwright test
```

When tests fail and notifications are enabled, Teams receives the failure analysis automatically.

---

## Configuration

### `AISettings.json`

Azure OpenAI connection settings.

| Key | Description | Example |
|-----|-------------|---------|
| `AIModelEndpoint` | Azure OpenAI Responses API endpoint | `https://<resource>.openai.azure.com/openai/v1/responses` |
| `ModelName` | Deployment / model name | `gpt-4o` |
| `ModelDeploymentName` | Azure deployment name (reference) | `my-gpt4o-deployment` |
| `ModelTemperature` | Response randomness (0–1) | `0.2` |
| `AIModelKey` | Azure OpenAI API key | `<your-api-key>` |

```json
{
  "AIModelEndpoint": "https://<your-resource>.openai.azure.com/openai/v1/responses",
  "ModelName": "gpt-4o",
  "ModelDeploymentName": "your-deployment-name",
  "ModelTemperature": 0.2,
  "AIModelKey": "<your-api-key>"
}
```

### `ExecutionSettings.json`

Runtime behavior for notifications and AI analysis.

| Key | Description | Default |
|-----|-------------|---------|
| `application` | Application name shown in Teams card | `"OrangeHRM"` |
| `browser` | Default browser label | `"Chrome"` |
| `environment` | Environment name (UAT, QA, Prod, etc.) | `"UAT"` |
| `TeamsWebHooksURL` | Microsoft Teams Incoming Webhook URL | `""` |
| `emailRecievers` | Email recipients list (for future email support) | `[]` |
| `PerformAIAnalysis` | Enable AI failure analysis | `true` |
| `sendExecutionResult` | Send execution result notifications | `true` |
| `sendOnlyOnFailure` | Notify only when tests fail | `true` |
| `sendMSTeamsNotification` | Enable Teams notifications | `true` |

```json
{
  "application": "OrangeHRM",
  "browser": "Chrome",
  "environment": "UAT",
  "TeamsWebHooksURL": "https://<your-org>.webhook.office.com/webhookb2/...",
  "emailRecievers": ["team@example.com"],
  "PerformAIAnalysis": true,
  "sendExecutionResult": true,
  "sendOnlyOnFailure": true,
  "sendMSTeamsNotification": true
}
```

### `AppConfigurations.json`

Application URLs per environment.

```json
{
  "UAT": {
    "URL": "https://opensource-demo.orangehrmlive.com/web/index.php/auth/login"
  }
}
```

### `playwright.config.ts`

Key reporter and screenshot settings:

```typescript
reporter: [
  ['html', { open: 'never', outputFolder: 'ExecutionResult' }],
  ['junit', { open: 'never', outputFile: './TestExecutionXML/TestExecutionResult.xml' }],
  ['./utilities/EmailReporter.ts']
],

use: {
  screenshot: 'only-on-failure',
}
```

---

## Project Structure

```
playwright_AI_FailureAnalysis/
├── agents/
│   └── automation-agent.md       # AI prompt template (placeholders: {{testName}}, {{failureSummary}}, {{logs}})
├── pages/
│   ├── LoginPage.pom.ts          # Sample Page Object Model
│   └── PageBase.pom.ts
├── tests/
│   └── login.spec.ts             # Sample Playwright test
├── utilities/
│   ├── aiUtility.ts              # Azure OpenAI client and prompt loading
│   ├── EmailReporter.ts          # Custom Playwright reporter (entry point)
│   ├── ImageUtility.ts           # Screenshot highlight overlay
│   ├── ReadTestExecutionResultxml.ts  # JUnit XML parsing and AI orchestration
│   └── SendTeamsNotification.ts  # Teams Adaptive Card builder
├── TestExecutionXML/             # JUnit XML output (gitignored)
├── ExecutionResult/              # HTML report output (gitignored)
├── AISettings.json               # Azure OpenAI configuration
├── ExecutionSettings.json        # Notification and AI toggles
├── AppConfigurations.json        # Environment URLs
└── playwright.config.ts
```

---

## AI Agent Prompt

The file `agents/automation-agent.md` defines how the AI analyzes failures. Runtime values are injected via placeholders:

| Placeholder | Source |
|-------------|--------|
| `{{testName}}` | Failed test name from JUnit XML |
| `{{failureSummary}}` | Lines matching `VERIFICATION:.*FAILED` in logs |
| `{{logs}}` | Full `system-out` execution logs |

### AI response schema

The agent returns strict JSON:

```json
{
  "failedStep": "Exact step/action that failed",
  "failureType": "Application Bug | Automation Issue | Timing Issue | Environment Issue | Test Data Issue | Unknown",
  "rootCause": "Detailed technical root cause based on evidence",
  "confidence": "High | Medium | Low",
  "suggestion": "Specific actionable fix or debugging recommendation",
  "logEvidence": ["Relevant log line 1", "Relevant log line 2"],
  "highlights": [
    {
      "x": 100,
      "y": 200,
      "width": 300,
      "height": 80,
      "reason": "Why this area is highlighted"
    }
  ]
}
```

### Customizing analysis behavior

Edit `agents/automation-agent.md` to:

- Change classification categories
- Add domain-specific instructions (e.g. your app's UI patterns)
- Adjust the JSON output schema

No TypeScript changes are required for prompt-only updates.

---

## Teams Notification

When `PerformAIAnalysis` is enabled, each failed test appears in the Teams Adaptive Card with:

- **Test Case Name**
- **Failed Step** — AI-identified failure point
- **Root Cause** — AI analysis summary
- **Suggestion** — Recommended next action
- **Highlighted Screenshot** — Failure screenshot with red overlay boxes

When AI analysis is disabled (`PerformAIAnalysis: false`), the card includes test name, extracted verification failures, and the raw screenshot.

The card also includes:

- Environment and application name
- Total / passed / failed / skipped counts
- Pass rate and execution timestamp

---

## Running Tests

```bash
# Run all tests
npx playwright test

# Run a specific test file
npx playwright test tests/login.spec.ts

# Run on a specific browser project
npx playwright test --project=Chrome

# Run with UI mode
npx playwright show-report ExecutionResult
```

### Expected flow after a failure

1. Test fails → Playwright captures screenshot and logs.
2. JUnit XML is written with attachment references:
   ```
   [[ATTACHMENT|..\test-results\...\test-failed-1.png]]
   ```
3. `EmailReporter` triggers AI analysis and Teams notification.
4. Console logs:
   ```
   Teams notification for failed tests with AI analysis is sent.
   ```

---

## CI/CD

A GitHub Actions workflow is included at `.github/workflows/playwright.yml`.

For AI analysis and Teams notifications in CI, configure secrets or pipeline variables for:

- `AISettings.json` values (endpoint, model, API key)
- `ExecutionSettings.json` → `TeamsWebHooksURL`

Example (GitHub Actions secrets approach):

```yaml
- name: Run Playwright tests
  run: npx playwright test
  env:
    AZURE_OPENAI_KEY: ${{ secrets.AZURE_OPENAI_KEY }}
```

You may inject config at runtime before tests execute, or maintain environment-specific config files outside the repository.

---

## Troubleshooting

### Azure OpenAI returns 400 — Unknown parameter `image_base64`

The Azure Responses API expects images as `input_image` with `image_url` (including data URI format):

```json
{
  "type": "input_image",
  "image_url": "data:image/png;base64,<base64-data>"
}
```

This project handles that in `aiUtility.ts` via `screenshotToImageDataUrl()`.

### Teams notification not received

- Verify `TeamsWebHooksURL` in `ExecutionSettings.json`
- Ensure `sendMSTeamsNotification` is `true`
- Confirm at least one test failed (when `sendOnlyOnFailure` is `true`)
- Check pipeline logs for webhook errors

### AI analysis failed but Teams still sent

This is expected. `ReadTestExecutionResultxml.ts` catches per-test AI errors and falls back to:

- Extracted verification failure lines
- Original screenshot (without highlights)
- Generic root cause / suggestion message

### Screenshot not embedded in Teams card

- Confirm the screenshot path exists relative to the JUnit XML directory
- Verify Playwright `screenshot: 'only-on-failure'` is enabled
- Check that the PNG attachment appears in `TestExecutionResult.xml` logs

### Empty failure summary

Failure summary is extracted from log lines matching:

```
VERIFICATION:.*FAILED
```

Ensure your test framework logs verification failures in this format (supported by `playwright-ts-automationframework`).

---

## Tech Stack

| Technology | Purpose |
|------------|---------|
| [Playwright](https://playwright.dev/) | Browser automation and test execution |
| [playwright-ts-automationframework](https://www.npmjs.com/package/playwright-ts-automationframework) | Page objects, logging, assertions |
| [Azure OpenAI Responses API](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/responses) | Multimodal AI analysis (text + image) |
| [Sharp](https://sharp.pixelplumbing.com/) | Image processing and highlight overlays |
| [xml2js](https://www.npmjs.com/package/xml2js) | JUnit XML parsing |
| [axios](https://axios-http.com/) | HTTP client for Azure OpenAI and Teams |
| Microsoft Teams Adaptive Cards | Rich failure notifications |

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/my-improvement`)
3. Commit your changes
4. Push to the branch
5. Open a Pull Request

Suggestions welcome for:

- Additional notification channels (Slack, email)
- Exposing `failureType` and `confidence` in Teams cards
- Azure DevOps / Jira integration for auto-bug creation

---

## License

ISC

---

## Author

**Ketan Pardeshi**

- GitHub: [@ketanp88](https://github.com/ketanp88)
- Repository: [playwright_AI_FailureAnalysis](https://github.com/ketanp88/playwright_AI_FailureAnalysis)

---

## Acknowledgements

Built to reduce manual failure triage time for automation engineers — turning raw Playwright failures into actionable, visual insights delivered directly to your team channel.
