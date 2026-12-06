/** Request after JwtAuthGuard: `user.userId` is the caller's user id. */
export interface AuthedRequest {
  user: { userId: string };
}
