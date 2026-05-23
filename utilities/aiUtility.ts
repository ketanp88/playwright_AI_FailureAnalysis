import fs from 'fs';
import path from 'path';
import aiSettings from '../AISettings.json';
import axios from 'axios';

const FAILED_VERIFICATION_LINE = /VERIFICATION:.*FAILED.*/g;

const AGENT_PROMPT_PATH = path.resolve(
  __dirname,
  '..',
  'agents',
  'automation-agent.md'
);

export interface AITestPayload {
  testName: string;
  failureSummary?: string;
  logs: string;
  screenshot?: string | null;
  screenshotPath?: string | null;
  errorContextPath?: string | null;
}

export function extractFailedVerificationSummary(logs: string | undefined): string {
  if (typeof logs !== 'string' || !logs) return '';
  const matches = logs.match(FAILED_VERIFICATION_LINE);
  return matches?.join('\n') ?? '';
}

export function resolveFailureSummary(test: {
  logs: string;
  failureSummary?: string;
}): string {
  return typeof test.failureSummary === 'string' && test.failureSummary
    ? test.failureSummary
    : extractFailedVerificationSummary(test.logs);
}

export function loadAutomationAgentPrompt(test: AITestPayload): string {
  const template = fs.readFileSync(AGENT_PROMPT_PATH, 'utf-8');
  const values: Record<string, string> = {
    testName: test.testName ?? '',
    failureSummary: resolveFailureSummary(test),
    logs: test.logs ?? '',
  };

  return template
    .split('{{testName}}')
    .join(values.testName)
    .split('{{failureSummary}}')
    .join(values.failureSummary)
    .split('{{logs}}')
    .join(values.logs);
}

export function buildAIPayload(test: {
  testName: string;
  logs: string;
  screenshot: string | null;
  errorContext: string | null;
}): AITestPayload {
  return {
    testName: test.testName,
    failureSummary: extractFailedVerificationSummary(test.logs),
    logs: test.logs,
    screenshot: test.screenshot,
    errorContextPath: test.errorContext,
  };
}

function screenshotToImageDataUrl(screenshotPath: string): string {
  const ext = path.extname(screenshotPath).toLowerCase();
  const mimeType =
    ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.webp'
        ? 'image/webp'
        : 'image/png';
  const base64 = fs.readFileSync(screenshotPath, { encoding: 'base64' });
  return `data:${mimeType};base64,${base64}`;
}

export async function callAzureAI(test: AITestPayload) {
  const screenshotPath = test.screenshot ?? test.screenshotPath ?? null;
  const imageDataUrl =
    screenshotPath && fs.existsSync(screenshotPath)
      ? screenshotToImageDataUrl(screenshotPath)
      : null;

  const endpoint = aiSettings.AIModelEndpoint;
  const prompt = loadAutomationAgentPrompt(test);

  try {
    const response = await axios.post(
      endpoint,
      {
        model: aiSettings.ModelName,
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text: prompt,
              },
              ...(imageDataUrl
                ? [
                    {
                      type: 'input_image',
                      image_url: imageDataUrl,
                    },
                  ]
                : []),
            ],
          },
        ],
        temperature: aiSettings.ModelTemperature,
      },
      {
        headers: {
          'api-key': aiSettings.AIModelKey,
          'Content-Type': 'application/json',
        },
      }
    );
    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.data) {
      console.error(
        'Azure AI request failed:',
        JSON.stringify(error.response.data, null, 2)
      );
    }
    throw error;
  }
}

export async function parseAIResponse(aiResponse: any) {
  try {
    const textOutput = aiResponse?.output?.[0]?.content?.[0]?.text;
    if (!textOutput) {
      throw new Error('No AI output text found');
    }
    const cleaned = textOutput
      .replace(/```json/g, '')
      .replace(/```/g, '')
      .trim();

    const parsed = await JSON.parse(cleaned);
    return parsed;
  } catch (error) {
    console.error('Failed to parse AI response:', error);
    console.error('Raw response:', JSON.stringify(aiResponse, null, 2));
    throw error;
  }
}
