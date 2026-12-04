import fs from 'node:fs';

const rules = JSON.parse(fs.readFileSync(new URL('../../shared/rules.json', import.meta.url), 'utf8'));

export const GROUPS = rules.groups;
export const CAN_RECEIVE = rules.canReceive;
export const DEFAULT_RADIUS_KM = rules.defaultRadiusKm;

const DAY = 86400000;
export const cooldownDays = (sex) => (sex === 'female' ? rules.cooldownDays.female : rules.cooldownDays.male);

export function daysLeft(donor, now = Date.now()) {
  if (!donor.lastDonation) return 0;
  const passed = Math.floor((now - Date.parse(donor.lastDonation)) / DAY);
  return Math.max(0, cooldownDays(donor.sex) - passed);
}

export function isEligible(donor, now = Date.now()) {
  return donor.age >= rules.minAge && donor.age <= rules.maxAge && donor.weight >= rules.minWeightKg && daysLeft(donor, now) === 0;
}

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function matchDonors(request, hospital, donors, radiusKm = DEFAULT_RADIUS_KM, now = Date.now()) {
  return donors
    .filter((d) => d.available && isEligible(d, now) && CAN_RECEIVE[request.group].includes(d.group))
    .map((d) => ({ ...d, km: distanceKm(hospital, d) }))
    .filter((d) => d.km <= (d.radiusKm ?? radiusKm))
    .sort((a, b) => a.km - b.km);
}

export const canDonateTo = (group) => GROUPS.filter((r) => CAN_RECEIVE[r].includes(group));
