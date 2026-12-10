import { describe, expect, it } from 'vitest';
import {
  evaluateMatch,
  type ReportForMatching
} from '../services/matchingEngine.js';

function makeReport(overrides: Partial<ReportForMatching> = {}): ReportForMatching {
  return {
    id: 'r-1',
    user_id: 'u-1',
    report_type: 'lost',
    item_name: 'Black Leather Wallet',
    category: 'wallet_bag',
    public_description: 'Black pebbled leather bi-fold wallet lost near cafeteria',
    location_label: 'College Cafeteria',
    approximate_latitude: 37.7749,
    approximate_longitude: -122.4194,
    event_timestamp: '2026-12-10T10:00:00.000Z',
    status: 'active',
    image_count: 1,
    attributes: {
      item_type: 'wallet',
      primary_colour: 'black',
      secondary_colour: 'silver',
      brand: 'Fossil',
      model: null,
      size: 'compact',
      visible_features: ['bi-fold', 'leather', 'silver clasp'],
      distinctive_features: ['edge scuff'],
      embedding_vector: null
    },
    ...overrides
  };
}

describe('Hybrid Multimodal Matching Engine', () => {
  it('scores identical/compatible lost and found items as high compatibility', () => {
    const lost = makeReport({ id: 'lost-1', user_id: 'u-1', report_type: 'lost' });
    const found = makeReport({
      id: 'found-1',
      user_id: 'u-2',
      report_type: 'found',
      item_name: 'Dark Leather Wallet',
      public_description: 'Found a dark leather bi-fold wallet outside the cafeteria',
      approximate_latitude: 37.7751,
      approximate_longitude: -122.4192,
      event_timestamp: '2026-12-10T12:30:00.000Z',
      attributes: {
        item_type: 'wallet',
        primary_colour: 'dark',
        secondary_colour: 'silver',
        brand: 'Fossil',
        model: null,
        size: 'compact',
        visible_features: ['bi-fold', 'leather', 'clasp'],
        distinctive_features: [],
        embedding_vector: null
      }
    });

    const result = evaluateMatch(lost, found);
    expect(result.match_score).toBeGreaterThanOrEqual(80);
    expect(['high_compatibility', 'strong_potential_match']).toContain(result.confidence_label);
    expect(result.explanation.length).toBeGreaterThanOrEqual(3);
  });

  it('prevents different categories (wallet vs laptop) from scoring high', () => {
    const lostWallet = makeReport({ id: 'lost-w', category: 'wallet_bag' });
    const foundLaptop = makeReport({
      id: 'found-l',
      user_id: 'u-2',
      report_type: 'found',
      item_name: 'Silver Laptop',
      category: 'electronics',
      public_description: 'Silver 14-inch aluminum laptop',
      attributes: {
        item_type: 'laptop',
        primary_colour: 'silver',
        secondary_colour: null,
        brand: 'Dell',
        model: 'XPS',
        size: '14 inch',
        visible_features: ['aluminum'],
        distinctive_features: [],
        embedding_vector: null
      }
    });

    const result = evaluateMatch(lostWallet, foundLaptop);
    expect(result.signals.category).toBe(0);
    expect(result.match_score).toBeLessThanOrEqual(30);
    expect(result.confidence_label).toBe('low_priority');
  });

  it('penalizes distant locations and large time gaps without crashing', () => {
    const lost = makeReport({ id: 'lost-1', user_id: 'u-1' });
    const foundFar = makeReport({
      id: 'found-far',
      user_id: 'u-2',
      report_type: 'found',
      approximate_latitude: 38.5816,
      approximate_longitude: -121.4944, // ~120 km away
      event_timestamp: '2026-10-01T10:00:00.000Z'
    });

    const result = evaluateMatch(lost, foundFar);
    expect(result.signals.location!).toBeLessThan(10);
    expect(result.signals.time!).toBeLessThan(30);
  });

  it('handles missing visual attributes and missing coordinates by renormalizing available signals', () => {
    const lostNoImg = makeReport({
      id: 'lost-no-img',
      user_id: 'u-1',
      image_count: 0,
      approximate_latitude: null,
      approximate_longitude: null,
      location_label: '',
      attributes: null
    });
    const foundNoImg = makeReport({
      id: 'found-no-img',
      user_id: 'u-2',
      report_type: 'found',
      image_count: 0,
      approximate_latitude: null,
      approximate_longitude: null,
      location_label: '',
      attributes: null
    });

    const result = evaluateMatch(lostNoImg, foundNoImg);
    expect(result.signals.visual).toBeNull();
    expect(result.signals.location).toBeNull();
    expect(result.match_score).toBeGreaterThan(70);
    expect(result.explanation.some((e) => e.includes('Incomplete evidence'))).toBe(true);
  });
});
