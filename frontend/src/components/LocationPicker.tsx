import { useEffect, useRef, useState } from 'react';
import { AlertCircle, MapPin } from 'lucide-react';

interface LocationPickerProps {
  latitude: number | null;
  longitude: number | null;
  locationLabel: string;
  onLocationChange: (lat: number | null, lng: number | null, label?: string) => void;
}

declare global {
  interface Window {
    google?: {
      maps?: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
          addListener: (event: string, cb: (e: { latLng?: { lat: () => number; lng: () => number } }) => void) => void;
          setCenter: (pos: { lat: number; lng: number }) => void;
        };
        Marker: new (opts: Record<string, unknown>) => {
          setPosition: (pos: { lat: number; lng: number }) => void;
        };
        places?: {
          Autocomplete: new (input: HTMLInputElement, opts?: Record<string, unknown>) => {
            addListener: (event: string, cb: () => void) => void;
            getPlace: () => {
              formatted_address?: string;
              name?: string;
              geometry?: { location?: { lat: () => number; lng: () => number } };
            };
          };
        };
      };
    };
  }
}

let googleMapsScriptPromise: Promise<boolean> | null = null;

function loadGoogleMaps(apiKey: string): Promise<boolean> {
  if (window.google?.maps) return Promise.resolve(true);
  if (googleMapsScriptPromise) return googleMapsScriptPromise;

  googleMapsScriptPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.google?.maps));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return googleMapsScriptPromise;
}

export function LocationPicker({
  latitude,
  longitude,
  locationLabel,
  onLocationChange
}: LocationPickerProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const mapRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const onChangeRef = useRef(onLocationChange);
  onChangeRef.current = onLocationChange;
  const initialCoordsRef = useRef({ lat: latitude ?? 37.775, lng: longitude ?? -122.419 });
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(
    apiKey ? null : 'Google Maps API key is not configured. Using manual approximate location entry.'
  );

  useEffect(() => {
    if (!apiKey) return;
    let mounted = true;
    loadGoogleMaps(apiKey).then((ok) => {
      if (!mounted) return;
      if (!ok || !window.google?.maps || !mapRef.current) {
        setMapsError('Google Maps failed to load. You can enter the approximate location manually.');
        return;
      }
      setMapsReady(true);

      const center = initialCoordsRef.current;
      const map = new window.google.maps.Map(mapRef.current, {
        center,
        zoom: 15,
        mapTypeControl: false,
        streetViewControl: false
      });

      const marker = new window.google.maps.Marker({
        map,
        position: center
      });

      map.addListener('click', (e) => {
        if (!e.latLng) return;
        const lat = Math.round(e.latLng.lat() * 1000) / 1000;
        const lng = Math.round(e.latLng.lng() * 1000) / 1000;
        marker.setPosition({ lat, lng });
        onChangeRef.current(lat, lng);
      });

      if (searchInputRef.current && window.google.maps.places?.Autocomplete) {
        const ac = new window.google.maps.places.Autocomplete(searchInputRef.current);
        ac.addListener('place_changed', () => {
          const place = ac.getPlace();
          const loc = place.geometry?.location;
          if (loc) {
            const lat = Math.round(loc.lat() * 1000) / 1000;
            const lng = Math.round(loc.lng() * 1000) / 1000;
            map.setCenter({ lat, lng });
            marker.setPosition({ lat, lng });
            onChangeRef.current(lat, lng, place.name || place.formatted_address);
          }
        });
      }
    });
    return () => {
      mounted = false;
    };
  }, [apiKey]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span className="inline-flex items-center gap-1 font-medium">
          <MapPin className="w-3.5 h-3.5 text-cyan-600" aria-hidden="true" />
          Approximate Area Coordinates (rounded to ~100m for privacy)
        </span>
        {latitude !== null && longitude !== null && (
          <span className="font-mono text-[11px] bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
            ~{latitude.toFixed(3)}, {longitude.toFixed(3)}
          </span>
        )}
      </div>

      {mapsError && (
        <div
          role="status"
          className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div>{mapsError}</div>
            <div className="mt-2 grid sm:grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] text-slate-600">Approx. Latitude (optional)</span>
                <input
                  type="number"
                  step="0.001"
                  value={latitude ?? ''}
                  onChange={(e) =>
                    onLocationChange(
                      e.target.value === '' ? null : Number(e.target.value),
                      longitude
                    )
                  }
                  placeholder="e.g. 37.775"
                  className="mt-0.5 w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-600">Approx. Longitude (optional)</span>
                <input
                  type="number"
                  step="0.001"
                  value={longitude ?? ''}
                  onChange={(e) =>
                    onLocationChange(
                      latitude,
                      e.target.value === '' ? null : Number(e.target.value)
                    )
                  }
                  placeholder="e.g. -122.419"
                  className="mt-0.5 w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {apiKey && (
        <div className="space-y-2">
          <input
            ref={searchInputRef}
            type="text"
            defaultValue={locationLabel}
            aria-label="Search place on Google Maps"
            placeholder="Search landmark or area with Google Places..."
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
          <div
            ref={mapRef}
            aria-label="Interactive Google Map for selecting approximate item location"
            className="h-52 w-full rounded-lg border border-slate-200 bg-slate-100"
          >
            {!mapsReady && (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Loading Google Maps...
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
