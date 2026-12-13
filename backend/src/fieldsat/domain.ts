import { z } from "zod";

export const cropSchema = z.enum(["paddy", "tea"]);
export const polygonSchema = z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(z.tuple([z.number(), z.number()])).min(4)).min(1) });
export const fieldSchema = z.object({ id: z.string(), name: z.string(), crop: cropSchema, time_zone: z.literal("Asia/Colombo"), geometry: polygonSchema });
export type Field = z.infer<typeof fieldSchema>;

const field = (id: string, name: string, crop: Field["crop"], ring: [number, number][]): Field => ({
  id, name, crop, time_zone: "Asia/Colombo", geometry: { type: "Polygon", coordinates: [ring] },
});
const rectangle = (west: number, south: number, east: number, north: number): [number, number][] => [
  [west, north], [east, north], [east, south], [west, south], [west, north],
];

export const productionFields: Field[] = [
  field("SL-PADDY-MINNERIYA", "Minneriya Paddy Fields", "paddy", rectangle(80.910, 8.020, 80.950, 8.050)),
  field("SL-PADDY-SAMMANTHURAI", "Sammanthurai Plains / Gal Oya Scheme", "paddy", rectangle(81.780, 7.340, 81.840, 7.400)),
  field("SL-PADDY-KALA-WEWA", "Mahaweli System H / Kala Wewa Basin", "paddy", rectangle(80.450, 7.990, 80.500, 8.040)),
  field("SL-TEA-PEDRO", "Pedro Tea Estate", "tea", rectangle(80.785, 6.955, 80.810, 6.975)),
];

const demoFields: Field[] = [
  field("SL-PADDY-POOR", "Poor-quality verification field", "paddy", rectangle(80.4050, 7.4862, 80.4060, 7.4872)),
  field("SL-PADDY-SAT-FAIL", "Satellite-failure verification field", "paddy", rectangle(80.4070, 7.4862, 80.4080, 7.4872)),
  field("SL-PADDY-WEATHER-FAIL", "Weather-failure verification field", "paddy", rectangle(80.4090, 7.4862, 80.4100, 7.4872)),
  field("SL-PADDY-INJECT", "Prompt-injection verification field", "paddy", rectangle(80.4130, 7.4862, 80.4140, 7.4872)),
  field("SL-PADDY-SLOW", "Slow-provider verification field", "paddy", rectangle(80.4110, 7.4862, 80.4120, 7.4872)),
];

export const allDemoFields = [...productionFields, ...demoFields];
export const normalizeFieldId = (id: string) => id.trim().toUpperCase();
export function lookupField(id: string, demo: boolean): Field | undefined {
  return (demo ? allDemoFields : productionFields).find((item) => item.id === normalizeFieldId(id));
}

export function centroid(field: Field): [number, number] {
  const ring = field.geometry.coordinates[0]!;
  let twiceArea = 0, longitudeSum = 0, latitudeSum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i]!; const [x2, y2] = ring[i + 1]!;
    const cross = x1 * y2 - x2 * y1;
    twiceArea += cross; longitudeSum += (x1 + x2) * cross; latitudeSum += (y1 + y2) * cross;
  }
  if (Math.abs(twiceArea) < 1e-12) throw new Error("A polygon must enclose a non-zero area.");
  return [longitudeSum / (3 * twiceArea), latitudeSum / (3 * twiceArea)];
}

export const weatherContextSchema = z.object({
  rainfall_last_7_days_mm: z.number(), rainy_days_last_7_days: z.number().int(),
  rainfall_last_48_hours_mm: z.number().nullable(), rainfall_forecast_next_48_hours_mm: z.number(),
  average_humidity_last_7_days: z.number().nullable(), heavy_rain_recent: z.boolean().nullable(), heavy_rain_expected: z.boolean(),
});
export type WeatherContext = z.infer<typeof weatherContextSchema>;
export const satelliteContextSchema = z.object({
  field_id: z.string(), current_mean_ndvi: z.number(), previous_mean_ndvi: z.number(), ndvi_change_percentage: z.number(),
  trend: z.enum(["significant_decline", "moderate_decline", "stable", "moderate_increase", "significant_increase"]),
  ndvi_standard_deviation: z.number(), field_uniformity: z.enum(["uniform", "moderately_variable", "uneven"]),
  valid_observations: z.number().int(), average_cloud_coverage_percentage: z.number(),
  data_quality: z.enum(["good", "moderate", "poor"]), provider_notes: z.string().nullable().optional(),
});
export type SatelliteContext = z.infer<typeof satelliteContextSchema>;

export function classifySatellite(current: number, previous: number, deviation: number, observations: number, cloud: number, usable: number, comparable = true) {
  if (previous === 0) throw new Error("Previous mean NDVI must be non-zero.");
  const change = ((current - previous) / previous) * 100;
  const trend: SatelliteContext["trend"] = change < -15 ? "significant_decline" : change < -5 ? "moderate_decline" : change <= 5 ? "stable" : change <= 15 ? "moderate_increase" : "significant_increase";
  const variation = current === 0 ? Infinity : Math.abs(deviation / current);
  const field_uniformity: SatelliteContext["field_uniformity"] = variation <= 0.1 ? "uniform" : variation <= 0.2 ? "moderately_variable" : "uneven";
  const data_quality: SatelliteContext["data_quality"] = observations < 2 || cloud > 60 || usable < 40 || !comparable ? "poor" : observations >= 4 && cloud <= 20 && usable >= 80 ? "good" : "moderate";
  return { change: Math.round(change * 10) / 10, trend, field_uniformity, data_quality };
}
