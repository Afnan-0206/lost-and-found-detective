import crypto from 'crypto';
import { getDb } from '../db/database.js';

export interface ReportForMatching {
  id: string;
  case_reference: string;
  report_type: 'lost' | 'found';
  item_name: string;
  category: string;
  public_description: string;
  location_label: string;
  approximate_latitude: number | null;
  approximate_longitude: number | null;
  event_timestamp: string;
  status: string;
  attributes: {
    item_type: string | null;
    primary_colour: string | null;
    secondary_colour: string | null;
    brand: string | null;
    model: string | null;
    size: string | null;
    visible_features: string[];
    distinctive_features: string[];
    embedding_vector: number[] | null;
  } | null;
  image_count: number;
}

export interface SignalBreakdown {
  visual: number | null;
  description: number | null;
  location: number | null;
  time: number | null;
  category: number;
}

export type ConfidenceLabel =
  | 'high_compatibility'
  | 'strong_potential_match'
  | 'possible_match'
  | 'low_priority';

export interface MatchComputationResult {
  lost_report_id: string;
  found_report_id: string;
  match_score: number;
  confidence_label: ConfidenceLabel;
  signals: SignalBreakdown;
  available_signals: string[];
  explanation: string[];
}

const BASE_WEIGHTS = {
  visual: 0.30,
  description: 0.25,
  location: 0.20,
  time: 0.15,
  category: 0.10
} as const;

const RELATED_CATEGORIES: Record<string, string[]> = {
  electronics: ['accessories'],
  wallet_bag: ['accessories', 'documents'],
  keys_id: ['accessories', 'documents'],
  documents: ['wallet_bag', 'keys_id'],
  clothing: ['accessories'],
  jewelry_watch: ['accessories'],
  eyewear: ['accessories'],
  accessories: ['electronics', 'wallet_bag', 'keys_id', 'clothing', 'jewelry_watch', 'eyewear'],
  other: []
};

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'near', 'was', 'were',
  'have', 'has', 'lost', 'found', 'item', 'left', 'around', 'about', 'some', 'very',
  'a', 'an', 'in', 'on', 'at', 'to', 'of', 'is', 'it'
]);

const COLOR_SYNONYMS: Record<string, string[]> = {
  black: ['dark', 'charcoal', 'ebony', 'jet'],
  dark: ['black', 'charcoal', 'navy'],
  white: ['ivory', 'cream', 'off-white', 'silver'],
  silver: ['grey', 'gray', 'metallic', 'white'],
  grey: ['gray', 'silver', 'charcoal'],
  gray: ['grey', 'silver', 'charcoal'],
  blue: ['navy', 'cobalt', 'cyan'],
  navy: ['blue', 'dark'],
  brown: ['tan', 'leather', 'camel', 'chestnut'],
  red: ['maroon', 'burgundy', 'crimson']
};

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

export function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

function tfCosineSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const vocab = Array.from(new Set([...tokensA, ...tokensB]));
  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const t of tokensA) freqA.set(t, (freqA.get(t) ?? 0) + 1);
  for (const t of tokensB) freqB.set(t, (freqB.get(t) ?? 0) + 1);
  const vecA = vocab.map((v) => freqA.get(v) ?? 0);
  const vecB = vocab.map((v) => freqB.get(v) ?? 0);
  return cosineSimilarity(vecA, vecB);
}

function colorMatchScore(c1: string | null | undefined, c2: string | null | undefined): number | null {
  if (!c1 || !c2) return null;
  const a = c1.trim().toLowerCase();
  const b = c2.trim().toLowerCase();
  if (!a || !b || a === 'unknown' || b === 'unknown') return null;
  if (a === b) return 100;
  if (COLOR_SYNONYMS[a]?.includes(b) || COLOR_SYNONYMS[b]?.includes(a)) return 75;
  return 10;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function computeCategoryCompatibility(catA: string, catB: string): number {
  const a = catA.trim().toLowerCase();
  const b = catB.trim().toLowerCase();
  if (a === b) return 100;
  if (RELATED_CATEGORIES[a]?.includes(b) || RELATED_CATEGORIES[b]?.includes(a)) {
    return 45;
  }
  return 0;
}

export function computeVisualCompatibility(
  lost: ReportForMatching,
  found: ReportForMatching
): { score: number | null; reasons: string[] } {
  const attrA = lost.attributes;
  const attrB = found.attributes;
  if (!attrA || !attrB) {
    return { score: null, reasons: [] };
  }

  const subScores: { value: number; weight: number }[] = [];
  const reasons: string[] = [];

  // Primary color
  const primaryColor = colorMatchScore(attrA.primary_colour, attrB.primary_colour);
  if (primaryColor !== null) {
    subScores.push({ value: primaryColor, weight: 0.35 });
    if (primaryColor >= 75) {
      reasons.push(
        `Primary colours are compatible (${attrA.primary_colour} vs. ${attrB.primary_colour}).`
      );
    } else {
      reasons.push(
        `Primary colours differ (${attrA.primary_colour} vs. ${attrB.primary_colour}).`
      );
    }
  }

  // Secondary color
  const secondaryColor = colorMatchScore(attrA.secondary_colour, attrB.secondary_colour);
  if (secondaryColor !== null) {
    subScores.push({ value: secondaryColor, weight: 0.1 });
  }

  // Brand & Model
  if (attrA.brand && attrB.brand && attrA.brand !== 'unknown' && attrB.brand !== 'unknown') {
    const brandA = attrA.brand.trim().toLowerCase();
    const brandB = attrB.brand.trim().toLowerCase();
    const brandScore = brandA === brandB ? 100 : brandA.includes(brandB) || brandB.includes(brandA) ? 80 : 0;
    subScores.push({ value: brandScore, weight: 0.25 });
    if (brandScore >= 80) {
      reasons.push(`Matching brand identified (${attrA.brand}).`);
    } else {
      reasons.push(`Reported brands differ (${attrA.brand} vs. ${attrB.brand}).`);
    }
  }

  // Item type
  if (attrA.item_type && attrB.item_type) {
    const typeTokensA = tokenize(attrA.item_type);
    const typeTokensB = tokenize(attrB.item_type);
    const typeSim = Math.max(
      jaccardSimilarity(typeTokensA, typeTokensB),
      attrA.item_type.toLowerCase() === attrB.item_type.toLowerCase() ? 1 : 0
    );
    subScores.push({ value: Math.round(typeSim * 100), weight: 0.15 });
    if (typeSim >= 0.5) {
      reasons.push(`Item type aligns (${attrA.item_type} / ${attrB.item_type}).`);
    }
  }

  // Visible + distinctive features overlap
  const featA = tokenize([...attrA.visible_features, ...attrA.distinctive_features].join(' '));
  const featB = tokenize([...attrB.visible_features, ...attrB.distinctive_features].join(' '));
  if (featA.length > 0 && featB.length > 0) {
    const featSim = tfCosineSimilarity(featA, featB);
    subScores.push({ value: Math.round(featSim * 100), weight: 0.25 });
    if (featSim >= 0.35) {
      reasons.push('Structured visual features show overlapping characteristics.');
    }
  }

  if (subScores.length === 0) {
    return { score: null, reasons: [] };
  }

  const totalWeight = subScores.reduce((acc, s) => acc + s.weight, 0);
  const weightedSum = subScores.reduce((acc, s) => acc + s.value * s.weight, 0);
  return {
    score: Math.round(weightedSum / totalWeight),
    reasons
  };
}

export function computeDescriptionSimilarity(
  lost: ReportForMatching,
  found: ReportForMatching
): { score: number | null; reasons: string[] } {
  const textA = [
    lost.item_name,
    lost.public_description,
    lost.attributes?.brand ?? '',
    lost.attributes?.model ?? '',
    ...(lost.attributes?.distinctive_features ?? [])
  ]
    .join(' ')
    .trim();

  const textB = [
    found.item_name,
    found.public_description,
    found.attributes?.brand ?? '',
    found.attributes?.model ?? '',
    ...(found.attributes?.distinctive_features ?? [])
  ]
    .join(' ')
    .trim();

  if (!textA || !textB) return { score: null, reasons: [] };

  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);
  const lexicalScore = tfCosineSimilarity(tokensA, tokensB) * 100;

  let finalScore = lexicalScore;
  const reasons: string[] = [];

  if (lost.attributes?.embedding_vector && found.attributes?.embedding_vector) {
    const embSim = cosineSimilarity(
      lost.attributes.embedding_vector,
      found.attributes.embedding_vector
    ) * 100;
    finalScore = embSim * 0.65 + lexicalScore * 0.35;
    if (finalScore >= 65) {
      reasons.push('Item descriptions and semantic embeddings show strong similarity.');
    }
  } else if (finalScore >= 50) {
    reasons.push('Item names and written descriptions share key descriptive terms.');
  }

  return { score: Math.round(Math.min(100, finalScore)), reasons };
}

export function computeLocationCompatibility(
  lost: ReportForMatching,
  found: ReportForMatching
): { score: number | null; reasons: string[] } {
  const hasCoordsA =
    lost.approximate_latitude !== null && lost.approximate_longitude !== null;
  const hasCoordsB =
    found.approximate_latitude !== null && found.approximate_longitude !== null;

  if (hasCoordsA && hasCoordsB) {
    const km = haversineKm(
      lost.approximate_latitude!,
      lost.approximate_longitude!,
      found.approximate_latitude!,
      found.approximate_longitude!
    );
    // Exponential distance decay: 100 at 0km, ~82 at 0.5km, ~67 at 1km, ~37 at 2.5km, ~13 at 5km
    const score = Math.round(100 * Math.exp(-0.4 * km));
    const reasons: string[] = [];
    if (km <= 0.5) {
      reasons.push(`Reported locations are within ${Math.round(km * 1000)}m of each other.`);
    } else if (km <= 3) {
      reasons.push(`Reported locations are reasonably close (${km.toFixed(1)} km apart).`);
    } else {
      reasons.push(`Reported locations are ${km.toFixed(1)} km apart.`);
    }
    return { score, reasons };
  }

  // Fallback to location label comparison
  const labelA = tokenize(lost.location_label || '');
  const labelB = tokenize(found.location_label || '');
  if (labelA.length === 0 || labelB.length === 0) {
    return { score: null, reasons: [] };
  }

  const labelSim = tfCosineSimilarity(labelA, labelB);
  const score = Math.round(labelSim * 100);
  const reasons: string[] = [];
  if (score >= 60) {
    reasons.push(`Location labels match closely ("${lost.location_label}" vs. "${found.location_label}").`);
  }
  return { score, reasons };
}

export function computeTimeCompatibility(
  lost: ReportForMatching,
  found: ReportForMatching
): { score: number | null; reasons: string[] } {
  const tLost = Date.parse(lost.event_timestamp);
  const tFound = Date.parse(found.event_timestamp);
  if (Number.isNaN(tLost) || Number.isNaN(tFound)) {
    return { score: null, reasons: [] };
  }

  const diffHours = (tFound - tLost) / (1000 * 60 * 60);
  const absHours = Math.abs(diffHours);

  // If found significantly before it was reported lost (> 48h earlier), penalize gently
  if (diffHours < -48) {
    const penaltyScore = Math.max(10, Math.round(50 * Math.exp(-0.01 * absHours)));
    return {
      score: penaltyScore,
      reasons: ['Found timestamp precedes the reported lost timestamp by more than 48 hours.']
    };
  }

  // Within 24h -> 90-100, 3 days -> ~75, 7 days -> ~55, 30 days -> ~20
  const days = absHours / 24;
  const score = Math.max(15, Math.round(100 * Math.exp(-0.075 * days)));
  const reasons: string[] = [];
  if (absHours <= 24) {
    reasons.push('Lost and found timestamps are within 24 hours.');
  } else if (days <= 7) {
    reasons.push(`Reporting dates are compatible (${Math.round(days)} day(s) apart).`);
  } else {
    reasons.push(`There is a ${Math.round(days)}-day interval between lost and found times.`);
  }
  return { score, reasons };
}

export function classifyScore(score: number): ConfidenceLabel {
  if (score >= 85) return 'high_compatibility';
  if (score >= 70) return 'strong_potential_match';
  if (score >= 50) return 'possible_match';
  return 'low_priority';
}

export function evaluateMatch(
  lost: ReportForMatching,
  found: ReportForMatching
): MatchComputationResult {
  const catScore = computeCategoryCompatibility(lost.category, found.category);
  const visualRes = computeVisualCompatibility(lost, found);
  const descRes = computeDescriptionSimilarity(lost, found);
  const locRes = computeLocationCompatibility(lost, found);
  const timeRes = computeTimeCompatibility(lost, found);

  const signals: SignalBreakdown = {
    visual: visualRes.score,
    description: descRes.score,
    location: locRes.score,
    time: timeRes.score,
    category: catScore
  };

  const availableEntries: { key: keyof typeof BASE_WEIGHTS; score: number; weight: number }[] = [
    { key: 'category', score: catScore, weight: BASE_WEIGHTS.category }
  ];

  if (visualRes.score !== null) {
    availableEntries.push({ key: 'visual', score: visualRes.score, weight: BASE_WEIGHTS.visual });
  }
  if (descRes.score !== null) {
    availableEntries.push({ key: 'description', score: descRes.score, weight: BASE_WEIGHTS.description });
  }
  if (locRes.score !== null) {
    availableEntries.push({ key: 'location', score: locRes.score, weight: BASE_WEIGHTS.location });
  }
  if (timeRes.score !== null) {
    availableEntries.push({ key: 'time', score: timeRes.score, weight: BASE_WEIGHTS.time });
  }

  const totalWeight = availableEntries.reduce((sum, e) => sum + e.weight, 0);
  let overallScore = Math.round(
    availableEntries.reduce((sum, e) => sum + e.score * (e.weight / totalWeight), 0)
  );

  // Hard category mismatch cap: a wallet should never rank highly against a laptop
  if (catScore === 0) {
    overallScore = Math.min(overallScore, 30);
  }

  const explanation: string[] = [];
  if (catScore === 100) {
    explanation.push(`Both reports identify the same item category (${lost.category}).`);
  } else if (catScore > 0) {
    explanation.push(`Categories are related (${lost.category} vs. ${found.category}).`);
  } else {
    explanation.push(`Categories are incompatible (${lost.category} vs. ${found.category}).`);
  }

  explanation.push(...visualRes.reasons, ...descRes.reasons, ...locRes.reasons, ...timeRes.reasons);

  const missingSignals: string[] = [];
  if (visualRes.score === null) missingSignals.push('visual attributes');
  if (locRes.score === null) missingSignals.push('location');
  if (timeRes.score === null) missingSignals.push('timestamp');
  if (missingSignals.length > 0) {
    explanation.push(
      `Incomplete evidence: ${missingSignals.join(', ')} unavailable; weights renormalized over available signals.`
    );
  }

  return {
    lost_report_id: lost.id,
    found_report_id: found.id,
    match_score: overallScore,
    confidence_label: classifyScore(overallScore),
    signals,
    available_signals: availableEntries.map((e) => e.key),
    explanation: Array.from(new Set(explanation))
  };
}

export function loadReportForMatching(reportId: string): ReportForMatching | null {
  const db = getDb();
  const report = db
    .prepare(
      `SELECT id, case_reference, report_type, item_name, category, public_description,
              location_label, approximate_latitude, approximate_longitude, event_timestamp, status
       FROM reports WHERE id = ?`
    )
    .get(reportId) as Omit<ReportForMatching, 'attributes' | 'image_count'> | undefined;

  if (!report) return null;

  const attrRow = db
    .prepare(
      `SELECT item_type, primary_colour, secondary_colour, brand, model, size,
              visible_features, distinctive_features, embedding_vector
       FROM item_attributes WHERE report_id = ?`
    )
    .get(reportId) as
    | {
        item_type: string | null;
        primary_colour: string | null;
        secondary_colour: string | null;
        brand: string | null;
        model: string | null;
        size: string | null;
        visible_features: string;
        distinctive_features: string;
        embedding_vector: string | null;
      }
    | undefined;

  const imageCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM report_images WHERE report_id = ?')
    .get(reportId) as { cnt: number };

  return {
    ...report,
    image_count: imageCountRow.cnt,
    attributes: attrRow
      ? {
          item_type: attrRow.item_type,
          primary_colour: attrRow.primary_colour,
          secondary_colour: attrRow.secondary_colour,
          brand: attrRow.brand,
          model: attrRow.model,
          size: attrRow.size,
          visible_features: JSON.parse(attrRow.visible_features || '[]'),
          distinctive_features: JSON.parse(attrRow.distinctive_features || '[]'),
          embedding_vector: attrRow.embedding_vector ? JSON.parse(attrRow.embedding_vector) : null
        }
      : null
  };
}

export function findAndPersistMatchesForReport(reportId: string, minScore = 40): MatchComputationResult[] {
  const db = getDb();
  const source = loadReportForMatching(reportId);
  if (!source) return [];

  const oppositeType = source.report_type === 'lost' ? 'found' : 'lost';
  const relatedCats = [source.category, ...(RELATED_CATEGORIES[source.category] ?? [])];
  const placeholders = relatedCats.map(() => '?').join(',');

  // Candidate filtering: opposite type, active/matched status, compatible category
  const candidateRows = db
    .prepare(
      `SELECT id FROM reports
       WHERE report_type = ?
         AND status IN ('active', 'matched')
         AND category IN (${placeholders})
         AND id != ?
       LIMIT 100`
    )
    .all(oppositeType, ...relatedCats, source.id) as { id: string }[];

  const results: MatchComputationResult[] = [];

  const upsertStmt = db.prepare(`
    INSERT INTO matches (
      id, lost_report_id, found_report_id, overall_score, confidence_label,
      component_scores, available_signals, explanation, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    ON CONFLICT(lost_report_id, found_report_id) DO UPDATE SET
      overall_score = excluded.overall_score,
      confidence_label = excluded.confidence_label,
      component_scores = excluded.component_scores,
      available_signals = excluded.available_signals,
      explanation = excluded.explanation,
      updated_at = datetime('now')
  `);

  const runInTx = db.transaction(() => {
    for (const row of candidateRows) {
      const candidate = loadReportForMatching(row.id);
      if (!candidate) continue;

      const lost = source.report_type === 'lost' ? source : candidate;
      const found = source.report_type === 'found' ? source : candidate;

      const computed = evaluateMatch(lost, found);
      if (computed.match_score < minScore) continue;

      const matchId = crypto.randomUUID();
      upsertStmt.run(
        matchId,
        computed.lost_report_id,
        computed.found_report_id,
        computed.match_score,
        computed.confidence_label,
        JSON.stringify(computed.signals),
        JSON.stringify(computed.available_signals),
        JSON.stringify(computed.explanation)
      );

      results.push(computed);
    }
  });

  runInTx();

  results.sort((a, b) => b.match_score - a.match_score);
  return results;
}
