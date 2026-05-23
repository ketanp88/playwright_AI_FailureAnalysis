import axios from 'axios';
import { logAction } from 'playwright-ts-automationframework';
import executionSettings from '../ExecutionSettings.json';
import https from 'https';
import fs from 'fs';

function msToSecondsLabel(value: number | string | null | undefined): string {
    const ms = Number(value);
    if (!Number.isFinite(ms)) return String(value ?? '—');
    return `${(ms / 1000).toFixed(3)}`;
}

function formatPercentageLabel(value: number | string | null | undefined): string {
    const p = Number(value);
    if (!Number.isFinite(p)) return String(value ?? '—');
    return `${p.toFixed(2)}%`;
}

export interface TeamsFailureNotificationContext {
    resultStatus: string;
    totals: {
        total: number;
        passed: number;
        failed: number;
        skipped: number;
        durationMs: number;
    };
    reportUrl?: string;
}

const DEFAULT_REPORT_URL =
    '';

export class SendTeamsNotifications  {
  
  async sendTeamsMsg(failedTestsAnalysis: Map<string, string>[], context: TeamsFailureNotificationContext) {
      const webhookUrl = await executionSettings.TeamsWebHooksURL;
      if (context.resultStatus.toLowerCase() !== 'failed') {
        return;
      }
      const performAIAnalysis = Boolean(await executionSettings.PerformAIAnalysis);
      const cardPayload = performAIAnalysis
        ? this.buildAdaptiveCardWithAIAnalysis(failedTestsAnalysis, context)
        : this.buildAdaptiveCard(failedTestsAnalysis, context);
      const httpsAgent = new https.Agent({
        rejectUnauthorized: false
      });
      await axios.post(webhookUrl, cardPayload, {
        headers: {
          'Content-Type': 'application/json'
        },
        httpsAgent: httpsAgent
      });
      logAction(
        performAIAnalysis
          ? 'Teams notification for failed tests with AI analysis is sent.'
          : 'Teams notification for failed tests is sent.'
      );
    };
    
    async sendTeamsNotificationForFailed(title: string, summary: string, facts: { name: string, value: string }[]) {
      let webhookUrl = await executionSettings.TeamsWebHooksURL;
      const httpsAgent = new https.Agent({
        rejectUnauthorized: false
      });
      try {
        await axios.post(webhookUrl, {
          "@type": "MessageCard",
          "@context": "http://schema.org/extensions",
          summary: summary,
          themeColor: "FF0000",
          title: title,
          sections: [
            {
              activityTitle: `** Execution Status Report for environment: ${await executionSettings.environment} **`,
              activitySubtitle: new Date().toLocaleString(),
              facts: facts,
              markdown: true
            }
          ]
        },
        {
          httpsAgent: httpsAgent
        }
      );
        
        logAction('Teams notification is sent.');
      } catch (error) {
        logAction('Failed to send Teams notification: ' +  (error as Error).message);
      }
    };

    async sendTeamsNotificationForFailedPerformance(title: string, summary: string,
      facts: {
        page: string;
        todaysValue: number | string;
        historicalAverage: number | string;
        timeDifference: number | string;
        percentageDifference: number | string;
        criteria?: string;
      }[]
    ) {
      const webhookUrl = await executionSettings.TeamsWebHooksURL;
    
      if (!webhookUrl) {
        logAction('Teams webhook URL is missing.');
        return;
      }
    
      const httpsAgent = new https.Agent({
        rejectUnauthorized: false
      });
    
      try {
        const environment = await executionSettings.environment;
        const performanceDetails = facts.map(f => { const criteriaLabel = f.criteria?.trim() ? f.criteria : 'Index'; 
          return `### 🔹 ${f.page} Page Load Time
          - ** Criteria: ${criteriaLabel} Page Load Time
          - ** Today's Average page load time: ${msToSecondsLabel(f.todaysValue)} seconds 
          - ** Historical average: ${msToSecondsLabel(f.historicalAverage)} seconds 
          - ** Time difference: ${msToSecondsLabel(f.timeDifference)} seconds 
          - ** Percentage difference: ${formatPercentageLabel(f.percentageDifference)}` ; 
        }).join("\n");
    
        const payload = {
          "@type": "MessageCard",
          "@context": "http://schema.org/extensions",
          summary: 'Performance of the following pages has degraded compared to the historical 90 days average.',
          themeColor: "FF0000",
          title: `🚨 ${title}`,
          sections: [
            {
              activityTitle: `Environment - ${environment}`,
              activitySubtitle: `Date: ${new Date().toISOString()}`,
              text: `Description: ${summary}\n\n${performanceDetails}`
            }
          ]
        };
    
        await axios.post(webhookUrl, payload, { httpsAgent });
        logAction('Teams notification for performance is sent.');
      } catch (error: any) {
        const errorMessage =
          error?.response?.data ||
          error?.message ||
          JSON.stringify(error);
    
        logAction('Failed to send Teams notification: ' + errorMessage);
      }
    }

    buildAdaptiveCardWithAIAnalysis(
      failedTestsAnalysis: Map<string, string>[],
      context: TeamsFailureNotificationContext
    ) {
      const environment = executionSettings.environment;
      const application = executionSettings.application;
      const result = context.resultStatus;
      const resultIcon = result.toLowerCase() === 'passed' ? '✅' : '❌';
      const executionTime = new Date().toLocaleString();
      const reportUrl = context.reportUrl ?? DEFAULT_REPORT_URL;
      const { total, passed, failed, skipped, durationMs } = context.totals;
      const passRate =
        total > 0 ? ((passed / total) * 100).toFixed(2) : '0.00';
      const summaryIntro =
        `Automation test execution status report for **${environment}** environment.`;
      const summaryStats = `**Run summary:** Total **${total}** · Passed **${passed}** · Failed **${failed}** · Skipped **${skipped}** · Pass rate **${passRate}%**·`;

      const facts = [
        { title: 'Environment', value: String(environment) },
        { title: 'Application', value: String(application) },
        { title: 'Executed By', value: 'Automation' },
        { title: 'Status', value: result },
        { title: 'Execution Time', value: executionTime },
        { title: 'Report Link', value: reportUrl }
      ];

      const toastSummary = `${environment} automation: ${result} · ${passed}/${total} passed · ${failed} failed`;
      const body: Record<string, unknown>[] = [
        {
          type: 'TextBlock',
          text: `${resultIcon} Automation execution **${result}** for environment **${environment}**`,
          weight: 'Bolder',
          size: 'Large',
          wrap: true
        },
        {
          type: 'TextBlock',
          text: summaryIntro,
          wrap: true
        },
        {
          type: 'TextBlock',
          text: summaryStats,
          wrap: true,
          spacing: 'Small'
        },
        {
          type: 'FactSet',
          facts
        },
        {
          type: 'TextBlock',
          text: '---',
          separator: true,
          spacing: 'Medium'
        }
      ];

      if (failedTestsAnalysis.length > 0) {
        body.push({
          type: 'TextBlock',
          text: '**Failed test analysis**',
          weight: 'Bolder',
          size: 'Medium',
          wrap: true,
          spacing: 'Medium'
        });
      }

      for (const test of failedTestsAnalysis) {
        const screenshotPath = (test.get('Screenshot') ?? '').trim();
        let base64Image: string | null = null;
        if (screenshotPath) {
          try {
            if (fs.existsSync(screenshotPath)) {
              base64Image = fs.readFileSync(screenshotPath, { encoding: 'base64' });
            } else {
              logAction(`Teams card: screenshot not found at path: ${screenshotPath}`);
            }
          } catch (e) {
            logAction(
              `Teams card: failed to read screenshot at path: ${screenshotPath}. Error: ${(e as Error).message}`
            );
          }
        }

        body.push(
          {
            type: 'TextBlock',
            text: `❌ ${test.get('Test Case Name')}`,
            weight: 'Bolder',
            size: 'Medium',
            wrap: true
          },
          {
            type: 'TextBlock',
            text: `**Failed Step:** ${test.get('Failed Step')}`,
            wrap: true
          },
          {
            type: 'TextBlock',
            text: `**AI Failure Analysis:** ${test.get('Root Cause')}`,
            wrap: true
          },
          {
            type: 'TextBlock',
            text: `**AI Suggestion:** ${test.get('Suggestion')}`,
            wrap: true
          },
          ...(base64Image
            ? [
                {
                  type: 'Image',
                  url: `data:image/png;base64,${base64Image}`,
                  size: 'Stretch'
                }
              ]
            : [
                {
                  type: 'TextBlock',
                  text: '_Screenshot not available for this failure._',
                  isSubtle: true,
                  wrap: true,
                  spacing: 'Small'
                }
              ]),
          {
            type: 'TextBlock',
            text: '--------------------------------------',
            spacing: 'Medium'
          }
        );
      }

      return {
        type: 'message',
        summary: toastSummary,
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            content: {
              $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
              type: 'AdaptiveCard',
              version: '1.4',
              msteams: { width: 'Full' },
              body
            }
          }
        ]
      };
    }

    buildAdaptiveCard(
      failedTestsAnalysis: Map<string, string>[],
      context: TeamsFailureNotificationContext
    ) {
      const environment = executionSettings.environment;
      const application = executionSettings.application;
      const result = context.resultStatus;
      const resultIcon = result.toLowerCase() === 'passed' ? '✅' : '❌';
      const executionTime = new Date().toLocaleString();
      const reportUrl = context.reportUrl ?? DEFAULT_REPORT_URL;
      const { total, passed, failed, skipped, durationMs } = context.totals;
      const passRate =
        total > 0 ? ((passed / total) * 100).toFixed(2) : '0.00';
      const summaryIntro =
        `Automation test execution status report for **${environment}** environment.`;
      const summaryStats = `**Run summary:** Total **${total}** · Passed **${passed}** · Failed **${failed}** · Skipped **${skipped}** · Pass rate **${passRate}%**·`;

      const facts = [
        { title: 'Environment', value: String(environment) },
        { title: 'Application', value: String(application) },
        { title: 'Executed By', value: 'Automation' },
        { title: 'Status', value: result },
        { title: 'Execution Time', value: executionTime },
        { title: 'Report Link', value: reportUrl }
      ];

      const toastSummary = `${environment} automation: ${result} · ${passed}/${total} ✅ Passed · ${failed} ❌ Failed`;
      const body: Record<string, unknown>[] = [
        {
          type: 'TextBlock',
          text: `${resultIcon} Automation execution **${result}** for environment **${environment}**`,
          weight: 'Bolder',
          size: 'Large',
          wrap: true
        },
        {
          type: 'TextBlock',
          text: summaryIntro,
          wrap: true
        },
        {
          type: 'TextBlock',
          text: summaryStats,
          wrap: true,
          spacing: 'Small'
        },
        {
          type: 'FactSet',
          facts
        },
        {
          type: 'TextBlock',
          text: '---',
          separator: true,
          spacing: 'Medium'
        }
      ];

      if (failedTestsAnalysis.length > 0) {
        body.push({
          type: 'TextBlock',
          text: '**Failed test analysis**',
          weight: 'Bolder',
          size: 'Medium',
          wrap: true,
          spacing: 'Medium'
        });
      }

      for (const test of failedTestsAnalysis) {
        const screenshotPath = (test.get('Screenshot') ?? '').trim();
        let base64Image: string | null = null;
        if (screenshotPath) {
          try {
            if (fs.existsSync(screenshotPath)) {
              base64Image = fs.readFileSync(screenshotPath, { encoding: 'base64' });
            } else {
              logAction(`Teams card: screenshot not found at path: ${screenshotPath}`);
            }
          } catch (e) {
            logAction(
              `Teams card: failed to read screenshot at path: ${screenshotPath}. Error: ${(e as Error).message}`
            );
          }
        }

        body.push(
          {
            type: 'TextBlock',
            text: `❌ ${test.get('Test Case Name')}`,
            weight: 'Bolder',
            size: 'Medium',
            wrap: true
          },
          {
            type: 'TextBlock',
            text: `**Failed Step:** ${test.get('Failed Step')}`,
            wrap: true
          },
          ...(base64Image
            ? [
                {
                  type: 'Image',
                  url: `data:image/png;base64,${base64Image}`,
                  size: 'Stretch'
                }
              ]
            : [
                {
                  type: 'TextBlock',
                  text: '_Screenshot not available for this failure._',
                  isSubtle: true,
                  wrap: true,
                  spacing: 'Small'
                }
              ]),
          {
            type: 'TextBlock',
            text: '--------------------------------------',
            spacing: 'Medium'
          }
        );
      }

      return {
        type: 'message',
        summary: toastSummary,
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            content: {
              $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
              type: 'AdaptiveCard',
              version: '1.4',
              msteams: { width: 'Full' },
              body
            }
          }
        ]
      };
    }
}