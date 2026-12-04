import test from 'node:test';
import assert from 'node:assert/strict';
import { CAN_RECEIVE, GROUPS, canDonateTo, daysLeft, isEligible, matchDonors } from '../src/rules.js';

const now = Date.parse('2026-12-04');
const donor = { group: 'O-', sex: 'male', age: 25, weight: 60, available: true, lat: 28.6, lng: 77.2, lastDonation: null };

test('every group can donate to itself; O- donates to all, AB+ only to AB+', () => {
  for (const g of GROUPS) assert.ok(CAN_RECEIVE[g].includes(g));
  assert.equal(canDonateTo('O-').length, 8);
  assert.deepEqual(canDonateTo('AB+'), ['AB+']);
});
test('canDonateTo is the exact inverse of CAN_RECEIVE', () => {
  for (const d of GROUPS) for (const r of GROUPS) assert.equal(canDonateTo(d).includes(r), CAN_RECEIVE[r].includes(d));
});
test('cooldown is 90 days for men and 120 for women', () => {
  const last = '2026-09-05';
  assert.equal(daysLeft({ ...donor, lastDonation: last }, now), 0);
  assert.equal(daysLeft({ ...donor, sex: 'female', lastDonation: last }, now), 30);
});
test('age and weight limits', () => {
  assert.equal(isEligible({ ...donor, age: 17 }, now), false);
  assert.equal(isEligible({ ...donor, age: 66 }, now), false);
  assert.equal(isEligible({ ...donor, weight: 44 }, now), false);
  assert.equal(isEligible(donor, now), true);
});
test('matching skips incompatible, unavailable and far donors', () => {
  const list = [donor, { ...donor, group: 'A+' }, { ...donor, available: false }, { ...donor, lat: 19 }];
  assert.equal(matchDonors({ group: 'O-' }, { lat: 28.6, lng: 77.2 }, list, 25, now).length, 1);
});
