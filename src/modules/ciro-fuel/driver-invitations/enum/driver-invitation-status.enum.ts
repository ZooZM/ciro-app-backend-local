export enum DriverInvitationStatus {
  SENT = 'sent',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  /**
   * Can no longer be accepted: its batch reached `maxAccepted`, or the car
   * changed owner after it was sent.
   */
  EXPIRED = 'expired',
}
