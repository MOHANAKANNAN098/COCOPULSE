import { GoogleGenAI, Type } from '@google/genai';

export interface CoconutDetection {
  id: number;
  label: string;
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0..1000
}

export interface CoconutAnalysisResult {
  estimatedCount: number;
  confidence: 'high' | 'medium' | 'low';
  confidenceScore: number;
  summary: string;
  detections: CoconutDetection[];
  modelUsed: string;
  disclaimer: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI vision counting.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampCoord(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1000, Math.round(n)));
}

export async function analyzeCoconutImage(
  base64Data: string,
  mimeType: string,
): Promise<CoconutAnalysisResult> {
  const ai = getGeminiClient();

  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const safeMime = ['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)
    ? mimeType
    : 'image/jpeg';

  const systemInstruction = `You are an agricultural computer-vision coconut counter assisting Indian coconut farmers and harvest brokers.
Your job is to inspect the provided photograph and count every distinct visible coconut (green tender, semi-mature, mature brown, husked or unhusked).
Rules:
1. Count each visible coconut strictly once. Do NOT double-count or hallucinate hidden coconuts that are not visible.
2. Provide accurate bounding boxes in normalized [ymin, xmin, ymax, xmax] coordinates on a 0 to 1000 scale for every clearly visible coconut (up to 80 individual boxes).
3. If there are NO coconuts in the image, return estimatedCount: 0, detections: [], and explain clearly in summary.
4. Ensure estimatedCount matches the number of distinct visible coconuts you identified.
5. Be honest about occlusion, overlapping piles, or poor lighting in confidence and summary.`;

  const prompt = `Identify and count every visible individual coconut in this image. Return the total estimatedCount, confidence level ("high", "medium", or "low"), confidenceScore (0-100), a short 1-sentence summary, and detections with 2D bounding boxes [ymin, xmin, ymax, xmax] in 0..1000 normalized coordinates.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: safeMime,
            data: cleanBase64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          estimatedCount: {
            type: Type.INTEGER,
            description: 'Total estimated number of distinct visible coconuts in the image.',
          },
          confidence: {
            type: Type.STRING,
            description: 'Overall detection confidence: high, medium, or low.',
          },
          confidenceScore: {
            type: Type.NUMBER,
            description: 'Numeric confidence percentage from 0 to 100.',
          },
          summary: {
            type: Type.STRING,
            description: 'Concise 1-sentence note on visibility, grouping, or occlusion.',
          },
          detections: {
            type: Type.ARRAY,
            description: 'Bounding boxes for each visible coconut.',
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.INTEGER },
                label: { type: Type.STRING },
                box_2d: {
                  type: Type.ARRAY,
                  items: { type: Type.NUMBER },
                  description: '[ymin, xmin, ymax, xmax] on 0..1000 scale',
                },
              },
              required: ['id', 'label', 'box_2d'],
            },
          },
        },
        required: ['estimatedCount', 'confidence', 'confidenceScore', 'summary', 'detections'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('AI vision model returned an empty response. Please try another photo.');
  }

  let parsed: {
    estimatedCount?: number;
    confidence?: string;
    confidenceScore?: number;
    summary?: string;
    detections?: Array<{ id?: number; label?: string; box_2d?: number[] }>;
  };

  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Could not parse AI vision output. Please retry with a clearer photograph.');
  }

  const normalizedDetections: CoconutDetection[] = Array.isArray(parsed.detections)
    ? parsed.detections
        .filter((d) => Array.isArray(d.box_2d) && d.box_2d.length === 4)
        .map((d, idx) => {
          const [ymin, xmin, ymax, xmax] = d.box_2d as number[];
          return {
            id: typeof d.id === 'number' ? d.id : idx + 1,
            label: typeof d.label === 'string' && d.label.trim() ? d.label.trim() : `Coconut #${idx + 1}`,
            box_2d: [
              clampCoord(Math.min(ymin, ymax)),
              clampCoord(Math.min(xmin, xmax)),
              clampCoord(Math.max(ymin, ymax)),
              clampCoord(Math.max(xmin, xmax)),
            ],
          };
        })
    : [];

  const estimatedCount = Math.max(
    0,
    Math.round(
      typeof parsed.estimatedCount === 'number' && Number.isFinite(parsed.estimatedCount)
        ? parsed.estimatedCount
        : normalizedDetections.length,
    ),
  );

  const rawConfidence = (parsed.confidence ?? 'medium').toLowerCase();
  const confidence: 'high' | 'medium' | 'low' =
    rawConfidence === 'high' || rawConfidence === 'low' ? rawConfidence : 'medium';

  const confidenceScore = Math.max(
    0,
    Math.min(100, Math.round(typeof parsed.confidenceScore === 'number' ? parsed.confidenceScore : 82)),
  );

  return {
    estimatedCount,
    confidence,
    confidenceScore,
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : `Detected ${estimatedCount} visible coconut(s) in the submitted image.`,
    detections: normalizedDetections,
    modelUsed: 'Gemini Vision (gemini-4-hydrogen)',
    disclaimer:
      'AI image counting provides an estimate and may not be 100% accurate in stacked or occluded piles. Always verify and adjust the count before completing the harvest record.',
  };
}

export function isCustomYoloConfigured(): boolean {
  const endpoint = process.env.YOLO_INFERENCE_ENDPOINT?.trim();
  if (!endpoint) return false;
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
