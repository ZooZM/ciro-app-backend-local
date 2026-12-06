export enum CarTransferStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
  /**
   * Set lazily: when someone acts on an overdue request, or when a new request
   * for the same car is created. Lists show overdue PENDING requests as EXPIRED.
   */
  EXPIRED = 'expired',
}
