import type { EventItem } from '../data/events';

export type TravelMode = 'DRIVE' | 'WALK' | 'BICYCLE' | 'TRANSIT';

export interface Coords {
  latitude: number;
  longitude: number;
}

export interface FeasibilityPolicy {
  travelMode?: TravelMode;
  bufferSeconds?: number; // Default: 10 minutes (600s)
  maxLegDurationSeconds?: number; // Default: 60 minutes (3600s)
  maxApiCallsPerRun?: number; // Default: 2 API calls per run
  checkFromCurrentLocation?: boolean; // Default: true
}

export interface LegFeasibilityResult {
  fromId: string;
  toId: string;
  travelDurationSeconds: number;
  distanceMeters: number;
  availableSeconds: number;
  isFeasible: boolean;
  source: 'routes_api' | 'cache' | 'local_estimate';
  reason: 'feasible' | 'overlap' | 'insufficient_time' | 'too_far';
}

export interface PlanFeasibilityOutcome {
  events: EventItem[];
  legs: LegFeasibilityResult[];
  allFeasible: boolean;
  currentLocation: Coords | null;
  apiCallsUsed: number;
}

interface StopNode {
  id: string;
  departureMs: number;
  arrivalMs: number;
  coords: Coords | null;
  waypoint: Record<string, unknown> | null;
  cacheKeyPart: string;
}

const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const pairCache = new Map<string, { durationSeconds: number; distanceMeters: number }>();

type RoutesResponse = {
  routes?: Array<{ legs?: Array<{ duration?: string; distanceMeters?: number }> }>;
};

function cancellationError(): Error {
  const error = new Error('Planning was cancelled.');
  error.name = 'AbortError';
  return error;
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw cancellationError();
}

// Bound the optional provider request, including body reading. An explicit
// caller cancellation remains distinct from a timeout/provider failure.
async function fetchRoutes(body: Record<string, unknown>, apiKey: string, signal?: AbortSignal): Promise<RoutesResponse | null> {
  checkCancelled(signal);
  const controller = new AbortController();
  let rejectCancelled: (reason: Error) => void = () => {};
  const cancelled = new Promise<never>((_, reject) => { rejectCancelled = reject; });
  const abort = () => { controller.abort(); rejectCancelled(cancellationError()); };
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 8000);
  try {
    const request = async (): Promise<RoutesResponse | null> => {
      const response = await fetch(ROUTES_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'routes.legs.duration,routes.legs.distanceMeters',
        },
        body: JSON.stringify(body), signal: controller.signal,
      });
      return response.ok ? await response.json() as RoutesResponse : null;
    };
    const result = await Promise.race([request(), cancelled]);
    checkCancelled(signal);
    return result;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

type EventLocationShape = EventItem & {
  latitude?: number;
  longitude?: number;
  coords?: { lat?: number; lng?: number; latitude?: number; longitude?: number };
};

function getStartMs(event: EventItem): number {
  const fromIso = Date.parse(event.startsAt || '');
  if (Number.isFinite(fromIso)) return fromIso;
  const fromCombined = Date.parse(`${event.date || ''} ${event.time || ''}`);
  if (Number.isFinite(fromCombined)) return fromCombined;
  const fromDate = Date.parse(event.date || '');
  return Number.isFinite(fromDate) ? fromDate : 0;
}

function getEndMs(event: EventItem): number {
  const fromIso = Date.parse(event.endsAt || '');
  if (Number.isFinite(fromIso)) return fromIso;
  const start = getStartMs(event);
  return start ? start + 60 * 60 * 1000 : 0;
}

function getEventCoords(event: EventItem): Coords | null {
  const loc = event as EventLocationShape;
  const lat = loc.latitude ?? loc.coords?.latitude ?? loc.coords?.lat;
  const lng = loc.longitude ?? loc.coords?.longitude ?? loc.coords?.lng;
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { latitude: lat, longitude: lng };
  }
  return null;
}

function getEventStopQuery(event: EventItem): string {
  const coords = getEventCoords(event);
  if (coords) return `${coords.latitude},${coords.longitude}`;
  return [event.venue, event.address || event.location].filter(Boolean).join(', ').trim();
}

function coordsToWaypoint(coords: Coords): Record<string, unknown> {
  return {
    location: {
      latLng: { latitude: coords.latitude, longitude: coords.longitude },
    },
  };
}

function eventToWaypoint(event: EventItem): Record<string, unknown> | null {
  const coords = getEventCoords(event);
  if (coords) return coordsToWaypoint(coords);
  const address = [event.venue, event.address || event.location].filter(Boolean).join(', ').trim();
  return address ? { address } : null;
}

function parseSeconds(duration?: string): number | null {
  if (!duration) return null;
  const match = /^(-?\d+(?:\.\d+)?)s$/.exec(duration.trim());
  return match ? Math.round(Number(match[1])) : null;
}

function estimateLocalLeg(
  a: Coords | null,
  b: Coords | null,
  mode: TravelMode
): { durationSeconds: number; distanceMeters: number } {
  if (!a || !b) return { durationSeconds: 900, distanceMeters: 0 };

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  const straightMeters = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  const roadMeters = Math.round(straightMeters * 1.25);

  const speedMps =
    mode === 'WALK' ? 1.35 : mode === 'BICYCLE' ? 4.2 : mode === 'TRANSIT' ? 7.5 : 11.2;
  return {
    durationSeconds: Math.max(120, Math.round(roadMeters / speedMps)),
    distanceMeters: roadMeters,
  };
}

function classifyLeg(
  fromId: string,
  toId: string,
  departureMs: number,
  arrivalMs: number,
  travelDurationSeconds: number,
  distanceMeters: number,
  source: LegFeasibilityResult['source'],
  policy: FeasibilityPolicy
): LegFeasibilityResult {
  const bufferSeconds = policy.bufferSeconds ?? 600;
  const maxLegDurationSeconds = policy.maxLegDurationSeconds ?? 3600;
  const availableSeconds = Math.floor((arrivalMs - departureMs) / 1000);

  if (availableSeconds <= 0) {
    return { fromId, toId, travelDurationSeconds, distanceMeters, availableSeconds, isFeasible: false, source, reason: 'overlap' };
  }
  if (travelDurationSeconds > maxLegDurationSeconds) {
    return { fromId, toId, travelDurationSeconds, distanceMeters, availableSeconds, isFeasible: false, source, reason: 'too_far' };
  }
  if (availableSeconds < travelDurationSeconds + bufferSeconds) {
    return { fromId, toId, travelDurationSeconds, distanceMeters, availableSeconds, isFeasible: false, source, reason: 'insufficient_time' };
  }
  return { fromId, toId, travelDurationSeconds, distanceMeters, availableSeconds, isFeasible: true, source, reason: 'feasible' };
}

function toEventNode(event: EventItem): StopNode {
  const coords = getEventCoords(event);
  return {
    id: event.id,
    departureMs: getEndMs(event),
    arrivalMs: getStartMs(event),
    coords,
    waypoint: eventToWaypoint(event),
    cacheKeyPart: coords
      ? `${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`
      : (event.location || event.venue || '').trim().toLowerCase(),
  };
}

function toCurrentLocationNode(coords: Coords, nowMs: number): StopNode {
  return {
    id: 'current-location',
    departureMs: nowMs,
    arrivalMs: nowMs,
    coords,
    waypoint: coordsToWaypoint(coords),
    cacheKeyPart: `${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`,
  };
}

// Evaluates an ordered stop chain using cache + local pre-checks + at most 1 multi-stop computeRoutes call.
async function evaluateOrderedChain(
  nodes: StopNode[],
  apiKey: string | undefined,
  policy: FeasibilityPolicy,
  budget: { used: number; limit: number },
  signal?: AbortSignal
): Promise<LegFeasibilityResult[]> {
  checkCancelled(signal);
  if (nodes.length < 2) return [];

  const mode = policy.travelMode ?? 'DRIVE';
  const maxLeg = policy.maxLegDurationSeconds ?? 3600;
  const results: Array<LegFeasibilityResult | null> = new Array(nodes.length - 1).fill(null);
  const uncachedIndices: number[] = [];

  for (let i = 0; i < nodes.length - 1; i += 1) {
    checkCancelled(signal);
    const a = nodes[i];
    const b = nodes[i + 1];
    const availableSeconds = Math.floor((b.arrivalMs - a.departureMs) / 1000);

    // 1. Free local check: overlap/backwards timing costs 0 API calls
    if (availableSeconds <= 0) {
      results[i] = classifyLeg(a.id, b.id, a.departureMs, b.arrivalMs, 0, 0, 'local_estimate', policy);
      continue;
    }

    // 2. Free session cache lookup per ordered pair & travel mode
    const key = a.cacheKeyPart && b.cacheKeyPart ? `${a.cacheKeyPart}->${b.cacheKeyPart}::${mode}` : null;
    if (key && pairCache.has(key)) {
      const cached = pairCache.get(key)!;
      results[i] = classifyLeg(a.id, b.id, a.departureMs, b.arrivalMs, cached.durationSeconds, cached.distanceMeters, 'cache', policy);
      continue;
    }

    // 3. Free local estimate pre-filter: skip API if way too far or obviously impossible
    const est = estimateLocalLeg(a.coords, b.coords, mode);
    if (a.coords && b.coords && (est.durationSeconds > maxLeg * 1.5 || availableSeconds < est.durationSeconds * 0.4)) {
      results[i] = classifyLeg(a.id, b.id, a.departureMs, b.arrivalMs, est.durationSeconds, est.distanceMeters, 'local_estimate', policy);
      continue;
    }

    uncachedIndices.push(i);
  }

  // 4. Single multi-stop computeRoutes call for remaining uncached consecutive legs (within budget)
  if (apiKey && uncachedIndices.length > 0 && budget.used < budget.limit) {
    const firstIdx = uncachedIndices[0];
    const lastIdx = uncachedIndices[uncachedIndices.length - 1] + 1;
    const originNode = nodes[firstIdx];
    const destNode = nodes[lastIdx];
    const intermediates = nodes
      .slice(firstIdx + 1, lastIdx)
      .map(n => n.waypoint)
      .filter((w): w is Record<string, unknown> => Boolean(w));

    const canCallBatch =
      originNode.waypoint &&
      destNode.waypoint &&
      intermediates.length === lastIdx - firstIdx - 1;

    if (canCallBatch) {
      budget.used += 1;
      try {
        const body: Record<string, unknown> = {
          origin: originNode.waypoint,
          destination: destNode.waypoint,
          travelMode: mode,
        };
        if (intermediates.length > 0) body.intermediates = intermediates;
        if (mode === 'DRIVE') body.routingPreference = 'TRAFFIC_AWARE';

        const json = await fetchRoutes(body, apiKey, signal);
        checkCancelled(signal);
        if (json) {
          const apiLegs = json.routes?.[0]?.legs;

          if (apiLegs && apiLegs.length === lastIdx - firstIdx) {
            for (let offset = 0; offset < apiLegs.length; offset += 1) {
              checkCancelled(signal);
              const legIdx = firstIdx + offset;
              const secs = parseSeconds(apiLegs[offset]?.duration);
              const dist = apiLegs[offset]?.distanceMeters ?? 0;
              if (secs !== null) {
                const a = nodes[legIdx];
                const b = nodes[legIdx + 1];
                const key = a.cacheKeyPart && b.cacheKeyPart ? `${a.cacheKeyPart}->${b.cacheKeyPart}::${mode}` : null;
                if (key) pairCache.set(key, { durationSeconds: secs, distanceMeters: dist });
                results[legIdx] = classifyLeg(a.id, b.id, a.departureMs, b.arrivalMs, secs, dist, 'routes_api', policy);
              }
            }
          }
        }
      } catch {
        checkCancelled(signal);
        // Fall through to local estimates for any unresolved legs.
      }
    }
  }

  // 5. Fill any remaining unresolved slots using local estimates (0 extra API calls)
  for (let i = 0; i < results.length; i += 1) {
    checkCancelled(signal);
    if (!results[i]) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const est = estimateLocalLeg(a.coords, b.coords, mode);
      results[i] = classifyLeg(a.id, b.id, a.departureMs, b.arrivalMs, est.durationSeconds, est.distanceMeters, 'local_estimate', policy);
    }
  }

  checkCancelled(signal);
  return results as LegFeasibilityResult[];
}

export async function evaluateSmartPlan(
  events: EventItem[],
  apiKey?: string,
  policy: FeasibilityPolicy = {},
  currentLocation: Coords | null = null,
  signal?: AbortSignal
): Promise<PlanFeasibilityOutcome> {
  checkCancelled(signal);
  const sorted = [...events.filter(ev => ev.status !== 'cancelled')].sort((a, b) => getStartMs(a) - getStartMs(b));
  const budget = { used: 0, limit: policy.maxApiCallsPerRun ?? 2 };

  const chainNodes: StopNode[] = [];
  if (sorted.length > 0 && currentLocation && (policy.checkFromCurrentLocation ?? true)) {
    chainNodes.push(toCurrentLocationNode(currentLocation, Date.now()));
  }
  for (const ev of sorted) {
    checkCancelled(signal);
    chainNodes.push(toEventNode(ev));
  }

  const legs = await evaluateOrderedChain(chainNodes, apiKey, policy, budget, signal);
  checkCancelled(signal);
  return {
    events: sorted,
    legs,
    allFeasible: legs.every(leg => leg.isFeasible),
    currentLocation,
    apiCallsUsed: budget.used,
  };
}

export async function generateSurprisePlan(
  pool: EventItem[],
  apiKey?: string,
  policy: FeasibilityPolicy = {},
  maxStops = 4,
  currentLocation: Coords | null = null,
  signal?: AbortSignal
): Promise<PlanFeasibilityOutcome> {
  checkCancelled(signal);
  const active = pool.filter(ev => ev.status !== 'cancelled');
  const candidates = [...active]
    .sort(() => Math.random() - 0.5)
    .sort((a, b) => getStartMs(a) - getStartMs(b));

  const budget = { used: 0, limit: policy.maxApiCallsPerRun ?? 2 };
  const mode = policy.travelMode ?? 'DRIVE';
  const shouldCheckStart = Boolean(currentLocation && (policy.checkFromCurrentLocation ?? true));
  const nowMs = Date.now();

  const chosen: EventItem[] = [];
  const chosenNodes: StopNode[] = [];
  if (shouldCheckStart && currentLocation) {
    chosenNodes.push(toCurrentLocationNode(currentLocation, nowMs));
  }

  for (const item of candidates) {
    checkCancelled(signal);
    if (chosen.length >= maxStops) break;
    const itemNode = toEventNode(item);
    const prevNode = chosenNodes[chosenNodes.length - 1];

    if (prevNode) {
      const gapSeconds = Math.floor((itemNode.arrivalMs - prevNode.departureMs) / 1000);
      if (gapSeconds <= (policy.bufferSeconds ?? 600)) continue;
      const quickEst = estimateLocalLeg(prevNode.coords, itemNode.coords, mode);
      if (gapSeconds < quickEst.durationSeconds * 0.7) continue;
    }

    chosen.push(item);
    chosenNodes.push(itemNode);
  }

  if (chosen.length === 0 && candidates.length > 0) {
    const fallbackSlice = candidates.slice(0, Math.min(candidates.length, maxStops));
    return evaluateSmartPlan(fallbackSlice, apiKey, { ...policy, maxApiCallsPerRun: 1 }, currentLocation, signal);
  }

  const legs = await evaluateOrderedChain(chosenNodes, apiKey, policy, budget, signal);
  checkCancelled(signal);
  return {
    events: chosen,
    legs,
    allFeasible: legs.every(leg => leg.isFeasible),
    currentLocation,
    apiCallsUsed: budget.used,
  };
}

export function buildFullPlanMapsUrl(
  events: EventItem[],
  travelMode: TravelMode = 'DRIVE',
  currentLocation: Coords | null = null
): string | null {
  const sorted = [...events].sort((a, b) => getStartMs(a) - getStartMs(b));
  const stops = sorted.map(getEventStopQuery).filter(Boolean);
  if (stops.length === 0) return null;

  const modeParam: Record<TravelMode, string> = {
    DRIVE: 'driving',
    WALK: 'walking',
    BICYCLE: 'bicycling',
    TRANSIT: 'transit',
  };

  if (stops.length === 1 && !currentLocation) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stops[0])}`;
  }

  const destination = stops[stops.length - 1];
  const waypoints = stops.slice(0, -1);

  // Use explicit currentLocation as origin if provided; otherwise omit origin so Maps starts at current spot.
  const query = [
    'api=1',
    ...(currentLocation
      ? [`origin=${encodeURIComponent(`${currentLocation.latitude},${currentLocation.longitude}`)}`]
      : []),
    `destination=${encodeURIComponent(destination)}`,
    `travelmode=${encodeURIComponent(modeParam[travelMode])}`,
    ...(waypoints.length > 0 ? [`waypoints=${encodeURIComponent(waypoints.join('|'))}`] : []),
  ];

  return `https://www.google.com/maps/dir/?${query.join('&')}`;
}
