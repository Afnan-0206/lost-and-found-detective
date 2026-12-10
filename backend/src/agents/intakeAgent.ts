import { aiService } from '../ai/aiService.js';
import type { ImageAnalysisResult, NormalizedDescriptionResult } from '../ai/types.js';
import { storageService } from '../storage/storageService.js';

export interface IntakeAgentInput {
  reportId: string;
  description: string;
  category: string;
  itemName: string;
  imagePaths: { storagePath: string; mimeType: string }[];
}

export interface IntakeAgentOutput {
  imageAnalysis: ImageAnalysisResult | null;
  normalizedDescription: NormalizedDescriptionResult;
  embeddingVector: number[] | null;
  missingWarnings: string[];
}

export async function runIntakeAgent(input: IntakeAgentInput): Promise<IntakeAgentOutput> {
  const missingWarnings: string[] = [];

  const normalizedDescription = await aiService.normalizeDescription(
    `${input.itemName}. ${input.description}`,
    input.category
  );

  let imageAnalysis: ImageAnalysisResult | null = null;
  if (input.imagePaths.length > 0) {
    const first = input.imagePaths[0];
    const buffer = await storageService.readImage(first.storagePath);
    imageAnalysis = await aiService.analyseImage(
      buffer,
      first.mimeType,
      `${input.itemName} (${input.category})`
    );
    if (imageAnalysis.warning) {
      missingWarnings.push(imageAnalysis.warning);
    }
  } else {
    missingWarnings.push('No photograph uploaded; visual matching signal will be unavailable.');
  }

  for (const field of normalizedDescription.missing_fields) {
    missingWarnings.push(`Missing or brief field: ${field.replace(/_/g, ' ')}`);
  }

  const embeddingVector = await aiService.embedText(
    `${input.itemName} ${input.category} ${normalizedDescription.cleaned_summary}`
  );

  return {
    imageAnalysis,
    normalizedDescription,
    embeddingVector,
    missingWarnings
  };
}
