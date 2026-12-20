// Pure review-transition + authorization helpers for the Manager queue.
// Kept framework-free so they can be unit-tested without HTTP or Supabase.

export type ReviewStatus =
  | 'submitted'
  | 'under_review'
  | 'awaiting_customer_information'
  | 'ready_to_quote'
  | 'quote_sent'
  | 'converted_to_order'
  | 'closed'
  | 'declined'
  | 'expired';

export const REVIEW_TRANSITIONS: Record<ReviewStatus, ReviewStatus[]> = {
  submitted: ['under_review', 'declined', 'expired'],
  under_review: ['ready_to_quote', 'awaiting_customer_information', 'declined', 'closed'],
  awaiting_customer_information: ['ready_to_quote', 'under_review', 'declined', 'closed'],
  ready_to_quote: ['quote_sent', 'declined', 'closed'],
  quote_sent: ['converted_to_order', 'closed', 'declined'],
  converted_to_order: ['closed'],
  closed: [],
  declined: [],
  expired: [],
};

export const REVIEW_STATUSES = Object.keys(REVIEW_TRANSITIONS) as ReviewStatus[];

export type ReviewRole = 'manager' | 'admin' | 'customer' | 'support' | 'production';

export type ReviewActor = {
  role: ReviewRole;
  isAdmin: boolean;
  assignedToMe: boolean;
};

/**
 * A manager may only act on requests assigned to them; an admin may act on any;
 * everyone else may not review.
 */
export function canReview(actor: ReviewActor): boolean {
  if (actor.isAdmin) return true;
  if (actor.role !== 'manager') return false;
  return actor.assignedToMe;
}

export function isValidTransition(current: ReviewStatus, next: ReviewStatus): boolean {
  return REVIEW_TRANSITIONS[current]?.includes(next) ?? false;
}

export function reviewPatch(
  current: ReviewStatus,
  next: ReviewStatus,
): { status: ReviewStatus } | null {
  return isValidTransition(current, next) ? { status: next } : null;
}
