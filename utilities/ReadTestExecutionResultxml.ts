import fs from 'fs';
import path from 'path';
import xml2js from 'xml2js';
import { buildAIPayload, extractFailedVerificationSummary } from '../utilities/aiUtility';
import { callAzureAI } from '../utilities/aiUtility';
import { parseAIResponse } from '../utilities/aiUtility';
import { resolveScreenshotWithHighlights } from '../utilities/ImageUtility';
import { logError } from 'playwright-ts-automationframework';

interface TestCaseData {
    testName: string;
    status: 'PASSED' | 'FAILED';
    logs: string;
    screenshot: string | null;
    errorContext: string | null;
}

interface ParsedTestcase {
  $: { name: string };
  failure?: unknown;
  error?: unknown;
  'system-out'?: string | { _?: string };
}

function flattenTestcases(parsed: Record<string, unknown>): unknown[] {
  const suitesRoot = parsed.testsuites as Record<string, unknown> | undefined;
  if (!suitesRoot) return [];

  const suitesRaw = suitesRoot.testsuite;
  if (suitesRaw == null) return [];

  const suiteArray = Array.isArray(suitesRaw) ? suitesRaw : [suitesRaw];
  const flattened: unknown[] = [];

  for (const suite of suiteArray) {
    if (!suite || typeof suite !== 'object') continue;
    const tcRaw = (suite as Record<string, unknown>).testcase;
    if (tcRaw == null) continue;
    const forSuite = Array.isArray(tcRaw) ? tcRaw : [tcRaw];
    flattened.push(...forSuite);
  }

  return flattened;
}

export async function extractPlaywrightResults(xmlPath: string): Promise<TestCaseData[]> {
  const xmlContent = fs.readFileSync(xmlPath, 'utf-8');

  const parser = new xml2js.Parser({
    explicitArray: false,
    trim: true
  });

  const parsed = await parser.parseStringPromise(xmlContent);
  const testArray = flattenTestcases(parsed);
  const results: TestCaseData[] = [];

  for (const tc of testArray) {
    if (
      tc == null ||
      typeof tc !== 'object' ||
      !('$' in tc) ||
      !(tc as ParsedTestcase).$?.name
    ) {
      continue;
    }

    const row = tc as ParsedTestcase;
    const testName = row.$.name;
    const status: 'PASSED' | 'FAILED' =
      row.failure != null || row.error != null ? 'FAILED' : 'PASSED';
    const sysOut = row['system-out'];
    const rawLogs =
      typeof sysOut === 'string' ? sysOut : (sysOut?._ ?? '');
    const logs = rawLogs.trim();
    const screenshotMatch = logs.match(/\[\[ATTACHMENT\|(.*?\.png)\]\]/);
    const screenshot = screenshotMatch ? screenshotMatch[1] : null;
    const mdMatch = logs.match(/\[\[ATTACHMENT\|(.*?\.md)\]\]/);
    const errorContext = mdMatch ? mdMatch[1] : null;

    results.push({
      testName,
      status,
      logs,
      screenshot,
      errorContext
    });
  }
  return results;
}

export async function analyzeFailedTestsWithAI()
{
  let projectRoot = path.resolve(__dirname, '..');
  const xmlReportPath = path.join(projectRoot, 'TestExecutionXML', 'TestExecutionResult.xml');
  const xmlDir = path.dirname(xmlReportPath);
  const testExecutionResult = await extractPlaywrightResults(xmlReportPath);
        const failedTests = testExecutionResult
          .filter(test => test.status === 'FAILED')
          .map(test => ({
            ...test,
            screenshot: test.screenshot ? path.resolve(xmlDir, test.screenshot) : null,
            errorContext: test.errorContext ? path.resolve(xmlDir, test.errorContext) : null
        }));
        let failedTestsAnalysis: Map<string, string>[] = [];
        for (const test of failedTests) {
          let failedTestCaseData: Map<string, string> = new Map<string, string>();
          failedTestCaseData.set('Test Case Name', test.testName);
          try {
            const payload = buildAIPayload(test);
            const analysis = await callAzureAI(payload);
            const parsedAnalysis = await parseAIResponse(analysis);
            const screenshotForReport = await resolveScreenshotWithHighlights(
              test.screenshot,
              parsedAnalysis.highlights
            );
            failedTestCaseData.set('Failed Step', parsedAnalysis.failedStep ?? '');
            failedTestCaseData.set('Root Cause', parsedAnalysis.rootCause ?? '');
            failedTestCaseData.set('Suggestion', parsedAnalysis.suggestion ?? '');
            failedTestCaseData.set('Screenshot', screenshotForReport);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            logError(`AI analysis failed for "${test.testName}": ${message}`);
            const extractedLogs = extractFailedVerificationSummary(test.logs);
            failedTestCaseData.set('Failed Step', extractedLogs || 'AI analysis unavailable');
            failedTestCaseData.set(
              'Root Cause',
              'AI analysis failed; see execution logs for details.'
            );
            failedTestCaseData.set('Suggestion', 'Review logs and screenshot manually.');
            failedTestCaseData.set(
              'Screenshot',
              test.screenshot ?? 'No screenshot available'
            );
          }
          failedTestsAnalysis.push(failedTestCaseData);
        }
        return failedTestsAnalysis;
  }

  export async function analyzeFailedTests()
  {
        let projectRoot = path.resolve(__dirname, '..');
        const xmlReportPath = path.join(projectRoot, 'TestExecutionXML', 'TestExecutionResult.xml');
        const xmlDir = path.dirname(xmlReportPath);
        const testExecutionResult = await extractPlaywrightResults(xmlReportPath);
        const failedTests = testExecutionResult
          .filter(test => test.status === 'FAILED')
          .map(test => ({
            ...test,
            screenshot: test.screenshot ? path.resolve(xmlDir, test.screenshot) : null,
            errorContext: test.errorContext ? path.resolve(xmlDir, test.errorContext) : null
        }));
        let failedTestsAnalysis: Map<string, string>[] = [];
        for (const test of failedTests) {
          let failedTestCaseData: Map<string, string> = new Map<string, string>();
          let extractedLogs = extractFailedVerificationSummary(test.logs);
          failedTestCaseData.set("Test Case Name", test.testName);
          failedTestCaseData.set("Failed Step", extractedLogs);
          failedTestCaseData.set("Screenshot", test.screenshot ?? 'No screenshot available');
          failedTestsAnalysis.push(failedTestCaseData);
        }
        return failedTestsAnalysis;
  }