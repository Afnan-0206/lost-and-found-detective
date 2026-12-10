import type {
  AIProvider,
  ImageAnalysisResult,
  NormalizedDescriptionResult,
  PairwiseVisualComparisonResult
} from './types.js';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'near', 'was', 'were', 'have', 'has',
  'lost', 'found', 'item', 'left', 'around', 'about', 'some', 'very', 'into', 'your'
]);

export class FallbackAIProvider implements AIProvider {
  isAvailable(): boolean {
    return false;
  }

  getProviderName(): string {
    return 'deterministic-fallback';
  }

  async analyseImage(_imageBuffer: Buffer, _mimeType: string, hint?: string): Promise<ImageAnalysisResult> {
    return {
      itemCategory: 'other',
      itemType: null,
      primaryColor: null,
      secondaryColor: null,
      brand: null,
      model: null,
      visibleCharacteristics: [],
      distinctiveVisibleFeatures: [],
      uncertainAttributes: ['all_visual_attributes'],
      analysisConfidence: 0,
      provider: this.getProviderName(),
      aiAvailable: false,
      warning: hint
        ? 'Gemini image analysis is currently unavailable (API key not configured or provider unreachable). Please review and enter visual attributes manually.'
        : 'Gemini image analysis is unavailable. Text-based and metadata matching remain active.'
    };
  }

  async compareImages(): Promise<PairwiseVisualComparisonResult | null> {
    return null;
  }

  async normalizeDescription(description: string, category?: string): Promise<NormalizedDescriptionResult> {
    const tokens = description
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2 && !STOPWORDS.has(t));

    const unique = Array.from(new Set(tokens)).slice(0, 15);
    const missing: string[] = [];
    if (description.trim().length < 15) {
      missing.push('detailed_description');
    }

    return {
      cleaned_summary: description.trim(),
      extracted_keywords: unique,
      suggested_category: category ?? null,
      missing_fields: missing
    };
  }

  async generateVerificationQuestion(evidenceType: string, userPrompt: string): Promise<string> {
    const trimmed = userPrompt.trim();
    if (trimmed.endsWith('?')) return trimmed;
    return `Can you verify the ${evidenceType.replace(/_/g, ' ')} (${trimmed})?`;
  }

  async embedText(_text: string): Promise<number[] | null> {
    return null;
  }
}
