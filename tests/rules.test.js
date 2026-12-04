import test from 'node:test';
import assert from 'node:assert/strict';
import { CAN_RECEIVE, daysLeft, isEligible, matchDonors } from '../src/lib/rules.js';

const now = Date.parse('2026-12-04');
const donor = { group: 'O-', sex: 'male', age: 25, weight: 60, available: true, lat: 28.6, lng: 77.2, lastDonation: null };

test('O- receives only O-, AB+ receives all', () => {
  assert.deepEqual(CAN_RECEIVE['O-'], ['O-']);
  assert.equal(CAN_RECEIVE['AB+'].length, 8);
});
test('cooldown is 90 days for men and 120 for women', () => {
  const last = '2026-09-05'; // 90 days before
  assert.equal(daysLeft({ ...donor, lastDonation: last }, now), 0);
  assert.equal(daysLeft({ ...donor, sex: 'female', lastDonation: last }, now), 30);
});
test('under-age donor is not eligible', () => {
  assert.equal(isEligible({ ...donor, age: 17 }, now), false);
});
test('matching skips incompatible, unavailable and far donors', () => {
  const list = [donor, { ...donor, group: 'A+' }, { ...donor, available: false }, { ...donor, lat: 19 }];
  assert.equal(matchDonors({ group: 'O-' }, { lat: 28.6, lng: 77.2 }, list, 25, now).length, 1);
});
