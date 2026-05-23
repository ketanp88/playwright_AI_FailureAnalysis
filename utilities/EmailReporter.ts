import type { TestCase, TestResult, FullResult } from '@playwright/test/reporter';
import { Reporter } from '@playwright/test/reporter';
import * as path from 'path';
import { logAction, logConsole } from 'playwright-ts-automationframework';
import executionSettings from '../ExecutionSettings.json';
import { SendTeamsNotifications } from './SendTeamsNotification';
import { analyzeFailedTests, analyzeFailedTestsWithAI } from '../utilities/ReadTestExecutionResultxml';


interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
  from: string;
  to: string[];
  templatePath?: string;
  projectRoot?: string;
  screenshotPath?: string;
}

interface TestSummary {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
  startTime: Date;
  endTime: Date;
}

interface FailedTestInfo {
  id: string;
  title: string;
  duration: number;
  failureReason: string;
  retries: number;
  filePath: string;
  line: number;
  column: number;
  screenshot?: string;
  projectName?: string;
}

export default class EmailReporter implements Reporter {
  private failedTests: FailedTestInfo[] = [];
  private emailConfig: EmailConfig;
  private summary: TestSummary;
  private resultSummary: Map<string, string> = new Map<string, string>();
  private projectRoot: string;
  
  constructor(emailConfig: EmailConfig) {
    this.emailConfig = {
      ...emailConfig,
      projectRoot: emailConfig.projectRoot || process.cwd(),
      screenshotPath: emailConfig.screenshotPath || 'test-results'
    };
    this.projectRoot = path.resolve(__dirname, '..');
    this.summary = {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      duration: 0,
      startTime: new Date(),
      endTime: new Date()
    };
  }

  onTestBegin(test: TestCase): void {
    if (this.summary.total === 0) {
      this.summary.startTime = new Date();
    }
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    this.resultSummary.set(test.title, result.status);
    if (result.status === 'failed') {
      const screenshotPath = this.captureScreenshot(test, result);
      
      this.failedTests.push({
        id: test.id,
        title: test.title,
        duration: result.duration,
        failureReason: result.error?.message || 'Unknown error',
        retries: result.retry,
        filePath: test.location.file,
        line: test.location.line,
        column: test.location.column,
        screenshot: screenshotPath,
        projectName: "Portal"
      });
    }
  }

  async onEnd(result: FullResult) {
    let totalCount = this.resultSummary.size;
    let passedCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    this.resultSummary.forEach((status) => {
      switch (status) {
        case 'passed':
          passedCount++;
          break;
        case 'failed':
          failedCount++;
          break;
        case 'skipped':
          skippedCount++;
          break;
      }
    });

    this.summary = {
      ...this.summary,
      total: totalCount,
      passed: passedCount,
      failed: failedCount,
      skipped: skippedCount,
      duration: result.duration,
      endTime: new Date()
      };
    let isSendOnlyOnFailure = await executionSettings.sendOnlyOnFailure;
    let isTeamsNotificationEnabled = await executionSettings.sendMSTeamsNotification;
    let isPerformAIAnalysis = await executionSettings.PerformAIAnalysis;
    logConsole("Send Only On Failure: " + await executionSettings.sendOnlyOnFailure);
    logConsole("Send Teams Notification: " + await executionSettings.sendMSTeamsNotification);
    logConsole("Perform AI Analysis (Teams): " + await isPerformAIAnalysis);
    let sendTeams = new SendTeamsNotifications();
    let resultStatus = "PASSED";
    let failureCount = await this.summary.failed;
    if (failureCount > 0) {
      resultStatus = "FAILED";
    }
      const shouldSend = !isSendOnlyOnFailure || failureCount > 0;
      if (shouldSend) {
        if (isTeamsNotificationEnabled) {
          if (failureCount > 0) {
            const performAIAnalysis = Boolean(await executionSettings.PerformAIAnalysis);
            const failedTestsAnalysis = performAIAnalysis ? await analyzeFailedTestsWithAI() : await analyzeFailedTests();
            await sendTeams.sendTeamsMsg(failedTestsAnalysis, {
              resultStatus,
              totals: {
                total: this.summary.total,
                passed: this.summary.passed,
                failed: this.summary.failed,
                skipped: this.summary.skipped,
                durationMs: this.summary.duration
              }
            });
          }
        } else {
          logAction('Teams Notifications is disabled');
        }
      } else {
        logAction('No test failures found.');
      }
  }

  private captureScreenshot(test: TestCase, result: TestResult): string | undefined {
    const screenshots = result.attachments.filter(attachment => 
      attachment.name === 'screenshot' && attachment.contentType === 'image/png'
    );

    if (screenshots.length > 0) {
      const screenshot = screenshots[screenshots.length - 1];
      const relativePath = path.relative(this.emailConfig.projectRoot!, screenshot.path!);
      return relativePath;
    }
    return undefined;
  }
}