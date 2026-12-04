import { z } from 'zod';
import { GROUPS } from './rules.js';
import { HttpError } from './errors.js';

export const parse = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) {
    const details = r.error.issues.map((i) => `${i.path.join('.') || 'value'}: ${i.message}`);
    throw new HttpError(400, details[0], details);
  }
  return r.data;
};

const today = () => new Date().toISOString().slice(0, 10);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD').refine((s) => !Number.isNaN(Date.parse(s)), 'invalid date');
const group = z.enum(GROUPS);
const name = z.string().trim().min(2).max(100);
const phone = z.string().trim().min(6).max(20).regex(/^[0-9+()\-\s]+$/, 'digits, spaces, + ( ) - only');
const password = z.string().min(8, 'at least 8 characters').max(100);
const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);
const address = z.string().trim().min(3).max(300);
const radiusKm = z.coerce.number().int().min(1).max(200).default(25);
const docName = z.string().trim().max(120).nullish();
const docData = z.string().max(2_200_000).nullish();

export const ageOn = (dob, now = new Date()) => {
  const d = new Date(dob);
  let a = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) a -= 1;
  return a;
};

const dobSchema = isoDate.refine((s) => s <= today(), 'cannot be in the future');
const registerDob = dobSchema.refine((s) => ageOn(s) >= 18 && ageOn(s) <= 65, 'donors must be 18 to 65');

export const registerSchema = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('donor'), name, email: z.string().trim().email().max(200), password, phone,
    group, sex: z.enum(['female', 'male']), dateOfBirth: registerDob,
    weight: z.coerce.number().min(45, 'minimum 45 kg to donate').max(300),
    lastDonation: isoDate.refine((s) => s <= today(), 'cannot be in the future').nullish(),
    lat, lng, address, radiusKm,
  }),
  z.object({
    role: z.literal('hospital'), name, email: z.string().trim().email().max(200), password, phone,
    address, lat, lng,
    registrationNo: z.string().trim().max(60).optional(),
    documentName: docName,
    documentData: docData,
  }),
]);

export const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1).max(100) });
export const passwordSchema = z.object({ current: z.string().min(1), next: password });
export const forgotPasswordSchema = z.object({ email: z.string().trim().email() });
export const resetPasswordSchema = z.object({ token: z.string().min(10).max(200), password });
export const verifyEmailSchema = z.object({ token: z.string().min(10).max(200) });

export const donorProfileSchema = z.object({
  name, phone,
  sex: z.enum(['female', 'male']),
  dateOfBirth: dobSchema,
  weight: z.coerce.number().min(20).max(300),
  lastDonation: isoDate.refine((s) => s <= today(), 'cannot be in the future').nullish(),
  available: z.boolean(),
  lat, lng, address, radiusKm,
});
export const hospitalProfileSchema = z.object({
  name, phone, address, lat, lng,
  registrationNo: z.string().trim().max(60).nullish(),
  signatoryName: z.string().trim().min(2).max(100).optional(),
  documentName: docName,
  documentData: docData,
});

export const requestSchema = z.object({
  group,
  units: z.coerce.number().int().min(1).max(10),
  urgency: z.enum(['Critical', 'Urgent', 'Routine']),
  note: z.string().trim().max(100).default(''),
});
export const respondSchema = z.object({ answer: z.enum(['accepted', 'declined']) });
export const donationSchema = z.object({ donorId: z.string().uuid() });
export const verifySchema = z.object({ verified: z.boolean() });
export const userStatusSchema = z.object({ isActive: z.boolean() });
export const geoSearchSchema = z.object({ q: z.string().trim().min(3).max(200) });
export const geoReverseSchema = z.object({ lat, lng });
export const reportRange = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  tzOffset: z.coerce.number().int().min(-720).max(840).default(0),
});
