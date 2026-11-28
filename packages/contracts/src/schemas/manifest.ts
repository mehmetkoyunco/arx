import { z } from "zod";
import { ARX_SCHEMA_VERSION, FILE_OWNERSHIP_MODES } from "../constants.js";

export const FileOwnershipSchema = z.enum(FILE_OWNERSHIP_MODES);

const SHA256_REGEX = /^[a-f0-9]{64}$/;

export const ManifestEntrySchema = z.object({
  path: z.string().min(1),
  ownership: FileOwnershipSchema,
  sha256: z
    .string()
    .regex(SHA256_REGEX, "sha256 must be 64 lowercase hex chars"),
  updatedAt: z.iso.datetime(),
});

export type ManifestEntry = z.infer<typeof ManifestEntrySchema>;

export const ManifestSchema = z.object({
  schemaVersion: z.literal(ARX_SCHEMA_VERSION),
  arxVersion: z.string().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  files: z.record(z.string().min(1), ManifestEntrySchema),
});

export type Manifest = z.infer<typeof ManifestSchema>;

export const RepairStateSchema = z.object({
  schemaVersion: z.literal(ARX_SCHEMA_VERSION),
  attempts: z.number().int().min(0),
  maxAttempts: z.number().int().min(1),
  lastFingerprints: z.array(z.string().regex(SHA256_REGEX)),
  repeatedFingerprints: z.array(z.string().regex(SHA256_REGEX)),
  escalated: z.boolean(),
  escalationReason: z.string().min(1).optional(),
  updatedAt: z.iso.datetime(),
});

export type RepairState = z.infer<typeof RepairStateSchema>;
