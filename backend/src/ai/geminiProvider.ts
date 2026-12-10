import { GoogleGenAI, Type } from '@google/genai';
import { env } from '../config/env.js';
import {
  ImageAnalysisSchema,
  NormalizedDescriptionSchema,
  PairwiseVisualComparisonSchema,
  type AIProvider,
  type ImageAnalysisResult,
  type NormalizedDescriptionResult,
  type PairwiseVisualComparisonResult
} from './types.js';

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') || msg.includes('503') || msg.includes('timed out') || msg.includes('ECONNRESET');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastError;
}

export class GeminiAIProvider implements AIProvider {
  private readonly client: GoogleGenAI;

  constructor(apiKey: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  isAvailable(): boolean {
    return Boolean(env.geminiApiKey);
  }

  getProviderName(): string {
    return `gemini:${env.geminiModel}`;
  }

  async analyseImage(imageBuffer: Buffer, mimeType: string, hint?: string): Promise<ImageAnalysisResult> {
    const base64Image = imageBuffer.toString('base64');

    const promptText = [
      'You are an objective forensic lost-and-found item analyst.',
      'Examine the uploaded image and extract ONLY what is visually observable.',
      'Do NOT fabricate brands, models, or features that cannot be clearly seen. Use null if unknown.',
      'Allowed itemCategory values: electronics, wallet_bag, keys_id, clothing, jewelry_watch, documents, eyewear, accessories, other.',
      hint ? `Reporter context (use only to disambiguate if visually consistent): ${hint}` : ''
    ]
      .filter(Boolean)
      .join(' ');

    const response = await withRetry(() =>
      withTimeout(
        this.client.models.generateContent({
          model: env.geminiModel,
          contents: [
            { inlineData: { mimeType, data: base64Image } },
            { text: promptText }
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                itemCategory: { type: Type.STRING },
                itemType: { type: Type.STRING, nullable: true },
                primaryColor: { type: Type.STRING, nullable: true },
                secondaryColor: { type: Type.STRING, nullable: true },
                brand: { type: Type.STRING, nullable: true },
                model: { type: Type.STRING, nullable: true },
                visibleCharacteristics: { type: Type.ARRAY, items: { type: Type.STRING } },
                distinctiveVisibleFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
                uncertainAttributes: { type: Type.ARRAY, items: { type: Type.STRING } },
                analysisConfidence: { type: Type.NUMBER }
              },
              required: [
                'itemCategory',
                'visibleCharacteristics',
                'distinctiveVisibleFeatures',
                'uncertainAttributes',
                'analysisConfidence'
              ]
            }
          }
        }),
        env.aiTimeoutMs,
        'Gemini Vision analysis'
      )
    );

    const rawText = response.text;
    if (!rawText) {
      throw new Error('Gemini returned empty response');
    }

    const parsed = ImageAnalysisSchema.parse(JSON.parse(rawText));
    return {
      ...parsed,
      provider: this.getProviderName(),
      aiAvailable: true,
      warning: null
    };
  }

  async compareImages(
    lostBuffer: Buffer,
    lostMime: string,
    foundBuffer: Buffer,
    foundMime: string
  ): Promise<PairwiseVisualComparisonResult | null> {
    const response = await withRetry(() =>
      withTimeout(
        this.client.models.generateContent({
          model: env.geminiModel,
          contents: [
            { inlineData: { mimeType: lostMime, data: lostBuffer.toString('base64') } },
            { inlineData: { mimeType: foundMime, data: foundBuffer.toString('base64') } },
            {
              text: 'Compare Image 1 (lost item) and Image 2 (found item). Identify only visually observable shared characteristics, conflicting characteristics, distinctive similarities, and unclear/occluded details. Do not guess ownership.'
            }
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                sharedVisibleCharacteristics: { type: Type.ARRAY, items: { type: Type.STRING } },
                conflictingVisibleCharacteristics: { type: Type.ARRAY, items: { type: Type.STRING } },
                distinctiveSimilarities: { type: Type.ARRAY, items: { type: Type.STRING } },
                unclearOrOccludedDetails: { type: Type.ARRAY, items: { type: Type.STRING } },
                needsHumanVerification: { type: Type.BOOLEAN }
              },
              required: [
                'sharedVisibleCharacteristics',
                'conflictingVisibleCharacteristics',
                'distinctiveSimilarities',
                'unclearOrOccludedDetails',
                'needsHumanVerification'
              ]
            }
          }
        }),
        env.aiTimeoutMs,
        'Gemini pairwise visual comparison'
      )
    );

    const rawText = response.text;
    if (!rawText) return null;
    const parsed = PairwiseVisualComparisonSchema.parse(JSON.parse(rawText));
    return { ...parsed, provider: this.getProviderName() };
  }

  async normalizeDescription(description: string, category?: string): Promise<NormalizedDescriptionResult> {
    const response = await withRetry(() =>
      withTimeout(
        this.client.models.generateContent({
          model: env.geminiModel,
          contents: [
            {
              text: `Normalize this lost/found item description into concise factual keywords and identify if key details (color, brand, location, or distinguishing mark) are missing. Category: ${category ?? 'unknown'}. Description: "${description}"`
            }
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                cleaned_summary: { type: Type.STRING },
                extracted_keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggested_category: { type: Type.STRING, nullable: true },
                missing_fields: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ['cleaned_summary', 'extracted_keywords', 'missing_fields']
            }
          }
        }),
        env.aiTimeoutMs,
        'Gemini description normalization'
      )
    );

    const rawText = response.text;
    if (!rawText) throw new Error('Gemini returned empty normalization response');
    return NormalizedDescriptionSchema.parse(JSON.parse(rawText));
  }

  async generateVerificationQuestion(evidenceType: string, userPrompt: string): Promise<string> {
    const trimmed = userPrompt.trim();
    if (trimmed.endsWith('?') && trimmed.length >= 12) {
      return trimmed;
    }
    try {
      const response = await withTimeout(
        this.client.models.generateContent({
          model: env.geminiModel,
          contents: [
            {
              text: `Rephrase this ownership verification prompt into one clear, polite, non-leading question without revealing the answer. Evidence type: ${evidenceType}. Prompt: "${trimmed}". Return only the question text.`
            }
          ]
        }),
        Math.min(env.aiTimeoutMs, 8000),
        'Gemini question phrasing'
      );
      const q = response.text?.trim();
      return q && q.length >= 8 ? q : `Please describe the ${evidenceType.replace(/_/g, ' ')}: ${trimmed}`;
    } catch {
      return `Please describe the ${evidenceType.replace(/_/g, ' ')}: ${trimmed}`;
    }
  }

  async embedText(text: string): Promise<number[] | null> {
    if (!text.trim()) return null;
    try {
      const response = await withTimeout(
        this.client.models.embedContent({
          model: env.geminiEmbeddingModel,
          contents: text
        }),
        Math.min(env.aiTimeoutMs, 8000),
        'Gemini text embedding'
      );
      const values = response.embeddings?.[0]?.values;
      return Array.isArray(values) && values.length > 0 ? values : null;
    } catch {
      return null;
    }
  }
}
