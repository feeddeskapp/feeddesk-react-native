export class FeedDeskApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'FeedDeskApiError';
  }

  get isSessionExpired(): boolean {
    return this.status === 401 && this.code === 'SDK_SESSION_EXPIRED';
  }

  get isPlanLimit(): boolean {
    return this.status === 402;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
}
