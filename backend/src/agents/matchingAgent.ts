import { getDb } from '../db/database.js';
import { aiService } from '../ai/aiService.js';
import { storageService } from '../storage/storageService.js';
import { findAndPersistMatchesForReport, type MatchComputationResult } from '../services/matchingEngine.js';

export interface MatchingAgentOutput {
  matches: MatchComputationResult[];
  highCompatibilityCount: number;
  pairwiseComparisonsRun: number;
}

/**
 * Matching Agent:
 * - Filters & ranks candidate opposite-type reports using cheap deterministic signals first
 * - Runs pairwise Gemini visual comparison only on top-K (K=3) strong candidates with images
 * - Persists ranked matches without duplicating
 * Restrictions: Cannot approve ownership, alter private evidence, or mark recovered.
 */
export async function runMatchingAgent(reportId: string): Promise<MatchingAgentOutput> {
  const matches = findAndPersistMatchesForReport(reportId, 40);
  const highCompatibilityCount = matches.filter((m) => m.match_score >= 70).length;

  let pairwiseComparisonsRun = 0;
  if (aiService.isAIAvailable() && matches.length > 0) {
    const db = getDb();
    const topCandidates = matches.filter((m) => m.match_score >= 60).slice(0, 3);

    for (const candidate of topCandidates) {
      const matchRow = db
        .prepare('SELECT id, pairwise_visual_analysis FROM matches WHERE lost_report_id = ? AND found_report_id = ?')
        .get(candidate.lost_report_id, candidate.found_report_id) as
        | { id: string; pairwise_visual_analysis: string | null }
        | undefined;

      if (!matchRow || matchRow.pairwise_visual_analysis) continue;

      const lostImg = db
        .prepare('SELECT storage_path, mime_type FROM report_images WHERE report_id = ? LIMIT 1')
        .get(candidate.lost_report_id) as { storage_path: string; mime_type: string } | undefined;

      const foundImg = db
        .prepare('SELECT storage_path, mime_type FROM report_images WHERE report_id = ? LIMIT 1')
        .get(candidate.found_report_id) as { storage_path: string; mime_type: string } | undefined;

      if (!lostImg || !foundImg) continue;

      const [lostBuf, foundBuf] = await Promise.all([
        storageService.readImage(lostImg.storage_path),
        storageService.readImage(foundImg.storage_path)
      ]);

      const pairwise = await aiService.compareImages(lostBuf, lostImg.mime_type, foundBuf, foundImg.mime_type);
      if (pairwise) {
        db.prepare('UPDATE matches SET pairwise_visual_analysis = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
          JSON.stringify(pairwise),
          matchRow.id
        );
        pairwiseComparisonsRun += 1;
      }
    }
  }

  return {
    matches,
    highCompatibilityCount,
    pairwiseComparisonsRun
  };
}
