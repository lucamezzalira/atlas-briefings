import { z } from "zod";

const tripId = z.string().regex(/^[a-z0-9-]{1,40}$/);

export const tripParams = z.strictObject({
  id: tripId,
});

export const catalogueQuery = z.looseObject({});

export const trip = z.strictObject({
  id: z.string(),
  name: z.string(),
  country: z.string(),
  tripType: z.enum(["family", "ski", "sea"]),
  priceFrom: z.number(),
  nights: z.number().int(),
  summary: z.string(),
  art: z.enum(["alpine", "lake", "coast", "beach", "aurora"]),
});

export const catalogueResponse = z.strictObject({
  items: z.array(trip),
});

export const errorResponse = z.strictObject({
  error: z.string(),
});

export const healthResponse = z.strictObject({
  status: z.literal("ok"),
});
