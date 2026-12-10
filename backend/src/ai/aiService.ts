import { env } from '../config/env.js';
import { FallbackAIProvider } from './fallbackProvider.js';
import { GeminiAIProvider } from './geminiProvider.js';
import type {
  AIProvider,
  ImageAnalysisResult,
  NormalizedDescriptionResult,
  PairwiseVisualComparisonResult
} from './types.js';

class AIService {
  private readonly fallback = new FallbackAIProvider();

  private getActiveProvider(): AIProvider {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_AI_IN_TESTS !== 'true') {
      return this.fallback;
    }
    if (env.geminiApiKey && env.geminiApiKey.trim().length > 0) {
      return new GeminiAIProvider(env.geminiApiKey.trim());
    }
    return this.fallback;
  }

  isAIAvailable(): boolean {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_AI_IN_TESTS !== 'true') {
      return false;
    }
    return Boolean(env.geminiApiKey && env.geminiApiKey.trim().length > 0);
  }

  getStatus(): { available: boolean; provider: string } {
    const active = this.getActiveProvider();
    return {
      available: active.isAvailable(),
      provider: active.getProviderName()
    };
  }

  async analyseImage(imageBuffer: Buffer, mimeType: string, hint?: string): Promise<ImageAnalysisResult> {
    const provider = this.getActiveProvider();
    if (!provider.isAvailable()) {
      return this.fallback.analyseImage(imageBuffer, mimeType, hint);
    }

    try {
      return await provider.analyseImage(imageBuffer, mimeType, hint);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown AI provider error';
      console.warn('[AIService] Vision analysis failed, falling back safely:', reason);
      const fallbackResult = await this.fallback.analyseImage(imageBuffer, mimeType, hint);
      return {
        ...fallbackResult,
        warning: `Gemini vision analysis failed (${reason}). Please enter or verify attributes manually.`
      };
    }
  }

  async compareImages(
    lostBuffer: Buffer,
    lostMime: string,
    foundBuffer: Buffer,
    foundMime: string
  ): Promise<PairwiseVisualComparisonResult | null> {
    const provider = this.getActiveProvider();
    if (!provider.isAvailable()) return null;
    try {
      return await provider.compareImages(lostBuffer, lostMime, foundBuffer, foundMime);
    } catch (err) {
      console.warn(
        '[AIService] Pairwise visual comparison unavailable:',
        err instanceof Error ? err.message : 'Unknown error'
      );
      return null;
    }
  }

  async normalizeDescription(description: string, category?: string): Promise<NormalizedDescriptionResult> {
    const provider = this.getActiveProvider();
    if (!provider.isAvailable()) {
      return this.fallback.normalizeDescription(description, category);
    }
    try {
      return await provider.normalizeDescription(description, category);
    } catch {
      return this.fallback.normalizeDescription(description, category);
    }
  }

  async generateVerificationQuestion(evidenceType: string, userPrompt: string): Promise<string> {
    const provider = this.getActiveProvider();
    return provider.generateVerificationQuestion(evidenceType, userPrompt);
  }

  async embedText(text: string): Promise<number[] | null> {
    const provider = this.getActiveProvider();
    if (!provider.isAvailable()) return null;
    return provider.embedText(text);
  }
}

export const aiService = new AIService();
