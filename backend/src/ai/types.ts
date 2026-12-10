import { z } from 'zod';

export const ImageAnalysisSchema = z.object({
  itemCategory: z.string().min(1),
  itemType: z.string().nullable(),
  primaryColor: z.string().nullable(),
  secondaryColor: z.string().nullable(),
  brand: z.string().nullable(),
  model: z.string().nullable().optional(),
  visibleCharacteristics: z.array(z.string()).default([]),
  distinctiveVisibleFeatures: z.array(z.string()).default([]),
  uncertainAttributes: z.array(z.string()).default([]),
  analysisConfidence: z.number().min(0).max(1),
  provider: z.string().optional(),
  aiAvailable: z.boolean().optional(),
  warning: z.string().nullable().optional()
});

export type ImageAnalysisResult = z.infer<typeof ImageAnalysisSchema>;

export const PairwiseVisualComparisonSchema = z.object({
  sharedVisibleCharacteristics: z.array(z.string()).default([]),
  conflictingVisibleCharacteristics: z.array(z.string()).default([]),
  distinctiveSimilarities: z.array(z.string()).default([]),
  unclearOrOccludedDetails: z.array(z.string()).default([]),
  needsHumanVerification: z.boolean(),
  provider: z.string().optional()
});

export type PairwiseVisualComparisonResult = z.infer<typeof PairwiseVisualComparisonSchema>;

export const NormalizedDescriptionSchema = z.object({
  cleaned_summary: z.string(),
  extracted_keywords: z.array(z.string()),
  suggested_category: z.string().nullable(),
  missing_fields: z.array(z.string())
});

export type NormalizedDescriptionResult = z.infer<typeof NormalizedDescriptionSchema>;

export interface AIProvider {
  isAvailable(): boolean;
  getProviderName(): string;
  analyseImage(imageBuffer: Buffer, mimeType: string, hint?: string): Promise<ImageAnalysisResult>;
  compareImages(
    lostBuffer: Buffer,
    lostMime: string,
    foundBuffer: Buffer,
    foundMime: string
  ): Promise<PairwiseVisualComparisonResult | null>;
  normalizeDescription(description: string, category?: string): Promise<NormalizedDescriptionResult>;
  generateVerificationQuestion(evidenceType: string, userPrompt: string): Promise<string>;
  embedText(text: string): Promise<number[] | null>;
}
