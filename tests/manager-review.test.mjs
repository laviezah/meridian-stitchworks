// Pure review-transition + authorization tests (no DB/HTTP).
import assert from 'node:assert/strict';
import {
  canReview,
  isValidTransition,
  reviewPatch,
  REVIEW_TRANSITIONS,
} from '../src/lib/manager/review.ts';

let pass = 0;
const ok = (n, c) => { assert.ok(c, n); pass++; console.log('PASS', n); };

// Authorization
ok('admin can review any', canReview({ role: 'admin', isAdmin: true, assignedToMe: false }));
ok('manager assigned can review', canReview({ role: 'manager', isAdmin: false, assignedToMe: true }));
ok('manager NOT assigned cannot review', !canReview({ role: 'manager', isAdmin: false, assignedToMe: false }));
ok('customer cannot review', !canReview({ role: 'customer', isAdmin: false, assignedToMe: true }));
ok('production cannot review', !canReview({ role: 'production', isAdmin: false, assignedToMe: true }));

// Transitions
ok('submitted -> under_review valid', isValidTransition('submitted', 'under_review'));
ok('under_review -> ready_to_quote valid', isValidTransition('under_review', 'ready_to_quote'));
ok('ready_to_quote -> quote_sent valid', isValidTransition('ready_to_quote', 'quote_sent'));
ok('quote_sent -> converted_to_order valid', isValidTransition('quote_sent', 'converted_to_order'));
ok('submitted -> quote_sent invalid (skip)', !isValidTransition('submitted', 'quote_sent'));
ok('under_review -> submitted invalid (backwards)', !isValidTransition('under_review', 'submitted'));
ok('converted_to_order -> quote_sent invalid (terminal)', !isValidTransition('converted_to_order', 'quote_sent'));
ok('closed has no transitions', REVIEW_TRANSITIONS.closed.length === 0);

// reviewPatch returns the patch only when valid
assert.deepEqual(reviewPatch('submitted', 'under_review'), { status: 'under_review' });
assert.equal(reviewPatch('submitted', 'quote_sent'), null);
pass++; console.log('PASS reviewPatch valid/invalid');

console.log(`\n==== ${pass} passed, 0 failed ====`);
process.exit(0);
