import { env } from '../config/env.js';

export interface GeocodeResult {
  available: boolean;
  formattedAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  message?: string;
}

export function isGoogleMapsConfigured(): boolean {
  return Boolean(env.googleMapsApiKey && env.googleMapsApiKey.trim().length > 0);
}

export async function geocodeLocation(address: string): Promise<GeocodeResult> {
  if (!isGoogleMapsConfigured()) {
    return {
      available: false,
      formattedAddress: null,
      latitude: null,
      longitude: null,
      message: 'Google Maps Geocoding API key is not configured. Using manual location text.'
    };
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', address);
    url.searchParams.set('key', env.googleMapsApiKey.trim());

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        available: false,
        formattedAddress: null,
        latitude: null,
        longitude: null,
        message: `Geocoding request failed with status ${res.status}`
      };
    }

    const data = (await res.json()) as {
      status: string;
      results?: {
        formatted_address: string;
        geometry: { location: { lat: number; lng: number } };
      }[];
    };

    const first = data.results?.[0];
    if (data.status !== 'OK' || !first) {
      return {
        available: true,
        formattedAddress: null,
        latitude: null,
        longitude: null,
        message: 'No matching place found'
      };
    }

    return {
      available: true,
      formattedAddress: first.formatted_address,
      latitude: Math.round(first.geometry.location.lat * 1000) / 1000,
      longitude: Math.round(first.geometry.location.lng * 1000) / 1000
    };
  } catch {
    return {
      available: false,
      formattedAddress: null,
      latitude: null,
      longitude: null,
      message: 'Google Maps Geocoding unavailable'
    };
  }
}
