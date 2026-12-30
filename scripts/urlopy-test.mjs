// Test zasady „najpierw stare dni”: node --test scripts/urlopy-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { allocateLeave, leaveAfter, splitFor } from "../services/leavePool.js";

const a = (id, dateFrom, workDays, status = "approved", kind = "vacation") => ({
  id, dateFrom, workDays, status, kind, year: Number(dateFrom.slice(0, 4)),
});
const g = (year, days) => ({ year, days });
const left = (allowances, absences) =>
  Object.fromEntries([...allocateLeave(allowances, absences)].map(([y, p]) => [y, p.left]));

test("styczeń schodzi z reszty poprzedniego roku", () => {
  assert.deepEqual(left([g(2026, 5)], [a(1, "2027-01-04", 2)]), { 2026: 3 });
  assert.deepEqual(left([g(2026, 5), g(2027, 26)], [a(1, "2027-01-04", 2)]), { 2026: 3, 2027: 26 });
});
test("nadmiar ponad resztę idzie w pulę własnego roku", () => {
  assert.deepEqual(left([g(2026, 1), g(2027, 26)], [a(1, "2027-01-04", 3)]), { 2026: 0, 2027: 24 });
  assert.deepEqual(left([g(2026, 1)], [a(1, "2027-01-04", 3)]), { 2026: 0, 2027: -2 });
});
test("urlop z 2026 nigdy nie bierze z 2027", () => {
  assert.deepEqual(left([g(2026, 1), g(2027, 26)], [a(1, "2026-12-28", 3)]), { 2026: -2, 2027: 26 });
});
test("grudzień ma pierwszeństwo przed styczniem niezależnie od kolejności wpisania", () => {
  const abs = [a(1, "2027-01-04", 2), a(2, "2026-12-30", 2)];
  assert.deepEqual(left([g(2026, 3), g(2027, 26)], abs), { 2026: 0, 2027: 25 });
});
test("przydziały i korekty ujemne się sumują", () => {
  assert.deepEqual(left([g(2026, 26), g(2026, -20)], [a(1, "2027-01-04", 2)]), { 2026: 4 });
});
test("L4, odrzucone i cofnięte nie ruszają puli", () => {
  const abs = [a(1, "2027-01-04", 2, "approved", "sick_leave"), a(2, "2027-01-04", 2, "rejected"), a(3, "2027-01-05", 1, "revoked")];
  assert.deepEqual(left([g(2026, 5)], abs), { 2026: 5 });
});
test("oczekujące nie zdejmują dni, ale widać, z której puli zejdą", () => {
  const p = allocateLeave([g(2026, 5), g(2027, 26)], [a(1, "2027-01-04", 2, "pending")]);
  assert.equal(p.get(2026).left, 5);
  assert.equal(p.get(2026).pendingDays, 2);
  assert.equal(p.get(2026).pendingCount, 1);
  assert.equal(p.get(2027).pendingCount, 0);
});
test("saldo po zatwierdzeniu i podział na pule", () => {
  const al = [g(2026, 1), g(2027, 26)];
  const req = a(9, "2027-01-04", 3, "pending");
  assert.equal(leaveAfter(al, [req], req), 24);
  assert.deepEqual(splitFor(al, [req], req), [{ year: 2026, days: 1 }, { year: 2027, days: 2 }]);
  assert.equal(leaveAfter([g(2026, 5)], [], req), 2);
});
test("grudniowy wniosek, który wypycha styczeń ponad przydział, daje minus", () => {
  const req = a(2, "2026-12-30", 1, "pending");
  assert.equal(leaveAfter([g(2026, 2)], [a(1, "2027-01-04", 2)], req), -1);
  assert.equal(leaveAfter([g(2026, 2), g(2027, 26)], [a(1, "2027-01-04", 2)], req), 0);
});
