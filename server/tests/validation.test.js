import test from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, registerSchema, requestSchema } from '../src/validation.js';

const donor = {
  role: 'donor', name: 'Asha Rao', email: 'asha@example.com', password: 'longenough1', phone: '+91 98765 43210',
  group: 'O+', sex: 'female', dateOfBirth: '1998-05-10', weight: 55, lat: 28.61, lng: 77.2, address: 'Connaught Place, New Delhi',
};

test('ageOn handles birthdays', () => {
  assert.equal(ageOn('2000-12-05', new Date('2026-12-04T00:00:00Z')), 25);
  assert.equal(ageOn('2000-12-04', new Date('2026-12-04T00:00:00Z')), 26);
});
test('valid donor registration passes', () => assert.ok(registerSchema.safeParse(donor).success));
test('rejects short password, underweight, under-age and bad group', () => {
  assert.equal(registerSchema.safeParse({ ...donor, password: 'short' }).success, false);
  assert.equal(registerSchema.safeParse({ ...donor, weight: 40 }).success, false);
  assert.equal(registerSchema.safeParse({ ...donor, dateOfBirth: '2015-01-01' }).success, false);
  assert.equal(registerSchema.safeParse({ ...donor, group: 'X+' }).success, false);
});
test('cannot self-register as admin', () => assert.equal(registerSchema.safeParse({ ...donor, role: 'admin' }).success, false));
test('request limits', () => {
  assert.ok(requestSchema.safeParse({ group: 'A+', units: 2, urgency: 'Critical' }).success);
  assert.equal(requestSchema.safeParse({ group: 'A+', units: 11, urgency: 'Critical' }).success, false);
  assert.equal(requestSchema.safeParse({ group: 'A+', units: 1, urgency: 'Whenever' }).success, false);
});
