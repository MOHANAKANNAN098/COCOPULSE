import { GoogleGenAI, Type } from '@google/genai';
import type { CoconutAnalysisResult, CoconutDetection } from '../src/types/index.ts';
import { getServerConfig } from './config.ts';

export async function analyzeCoconutImageWithGemini(
  imageBase64: string,
  mimeType: string,
): Promise<CoconutAnalysisResult> {
  const { geminiApiKey } = getServerConfig();
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const ai = new GoogleGenAI({ apiKey: geminiApiKey });
  const cleanData = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: cleanData,
            },
          },
          {
            text:
              'You are an agricultural vision counter for Indian coconut harvests. Carefully detect every individual visible coconut (green tender coconuts, husked brown coconuts, or mature coconuts) in this image. Return JSON with estimatedCount (exact count of detected coconuts), confidence ("high" | "medium" | "low"), confidenceScore (0 to 100), summary (1 short sentence), and detections array with id (1-based) and box_2d normalized [ymin, xmin, ymax, xmax] on a 0..1000 scale.',
          },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          estimatedCount: { type: Type.INTEGER },
          confidence: { type: Type.STRING },
          confidenceScore: { type: Type.INTEGER },
          summary: { type: Type.STRING },
          detections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.INTEGER },
                label: { type: Type.STRING },
                box_2d: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
              },
              required: ['id', 'box_2d'],
            },
          },
        },
        required: ['estimatedCount', 'confidence', 'confidenceScore', 'summary', 'detections'],
      },
    },
  });

  const text = response.text || '{}';
  const parsed = JSON.parse(text) as {
    estimatedCount?: number;
    confidence?: string;
    confidenceScore?: number;
    summary?: string;
    detections?: Array<{ id?: number; label?: string; box_2d?: number[] }>;
  };

  const detections: CoconutDetection[] = (parsed.detections || [])
    .filter((d) => Array.isArray(d.box_2d) && d.box_2d.length === 4)
    .map((d, idx) => ({
      id: idx + 1,
      label: d.label || `Coconut #${idx + 1}`,
      box_2d: [
        Math.max(0, Math.min(1000, Math.round(d.box_2d![0]))),
        Math.max(0, Math.min(1000, Math.round(d.box_2d![1]))),
        Math.max(0, Math.min(1000, Math.round(d.box_2d![2]))),
        Math.max(0, Math.min(1000, Math.round(d.box_2d![3]))),
      ],
    }));

  const count = Math.max(
    0,
    Number.isFinite(parsed.estimatedCount) ? Number(parsed.estimatedCount) : detections.length,
  );
  const conf =
    parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
      ? parsed.confidence
      : 'medium';

  return {
    estimatedCount: count,
    confidence: conf,
    confidenceScore: Math.max(0, Math.min(100, Number(parsed.confidenceScore || 82))),
    summary:
      parsed.summary ||
      `Detected ${count} coconuts in the uploaded harvest image. Please visually verify before confirming.`,
    detections,
    modelUsed: 'Gemini 2.5 Flash Vision (Server-Side)',
    disclaimer:
      'AI vision count is an estimate — verify overlaid bounding boxes and confirm or manually adjust before completing the session.',
  };
}
