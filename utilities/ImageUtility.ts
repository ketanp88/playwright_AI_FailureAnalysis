import { logError } from "playwright-ts-automationframework";
import fs from "fs";
import sharp from "sharp";

export type HighlightBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * When AI returns highlight boxes and a failure screenshot exists, writes an overlaid image
 * and returns that path. Otherwise returns the original screenshot path (or empty string).
 */
export async function resolveScreenshotWithHighlights(
  screenshotPath: string | null | undefined,
  highlights: HighlightBox[] | undefined | null
): Promise<string> {
  const fallback = screenshotPath ?? "";
  if (!highlights?.length) {
    return fallback;
  }
  if (screenshotPath == null || String(screenshotPath).trim() === "") {
    return fallback;
  }
  if (!fs.existsSync(screenshotPath)) {
    logError(
      `AI returned highlights but screenshot file is missing, skipping overlay: ${screenshotPath}`
    );
    return fallback;
  }
  const highlightedPath = `${screenshotPath}_highlighted.png`;
  try {
    await drawHighlights(screenshotPath, highlightedPath, highlights);
    return highlightedPath;
  } catch (e) {
    logError(`drawHighlights failed, using original screenshot path: ${e}`);
    return screenshotPath;
  }
}

export async function drawHighlights(
  inputPath: string, 
  outputPath: string, 
  boxes: { x: number; y: number; width: number; height: number } | { x: number; y: number; width: number; height: number }[]
) {
  const boxArray = Array.isArray(boxes) ? boxes : [boxes];
  
  if (!boxArray || boxArray.length === 0) {
    throw new Error("No highlight boxes provided");
  }

  if (inputPath == null || String(inputPath).trim() === "") {
    throw new Error("drawHighlights: inputPath is missing (Sharp cannot load the image).");
  }
  if (!fs.existsSync(inputPath)) {
    throw new Error(`drawHighlights: screenshot file not found: ${inputPath}`);
  }

  const metadata = await sharp(inputPath).metadata();
  const imgWidth = metadata.width;
  const imgHeight = metadata.height;

  if (!imgWidth || !imgHeight) {
    throw new Error("Unable to read image dimensions");
  }

  const rects = boxArray
    .map((box, index) => {
      return `
        <rect 
          x="${box.x}" 
          y="${box.y}" 
          width="${box.width}" 
          height="${box.height}"
          fill="rgba(255,0,0,0.2)" 
          stroke="red" 
          stroke-width="3"
        />
        <text 
          x="${box.x}" 
          y="${box.y - 5}" 
          fill="red" 
          font-size="14"
          font-weight="bold"
        >
          ${index + 1}
        </text>
      `;
    })
    .join("");

  const svg = `
    <svg width="${imgWidth}" height="${imgHeight}">
      ${rects}
    </svg>
  `;

  try {
    await sharp(inputPath)
      .composite([
        {
          input: Buffer.from(svg),
          top: 0,
          left: 0,
        },
      ])
      .toFile(outputPath);
    
  } catch (error) {
    logError('❌ Error compositing image:' + error);
    throw error;
  }
}