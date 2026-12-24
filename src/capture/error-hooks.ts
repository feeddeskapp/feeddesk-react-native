export type GlobalErrorHandler = (error: unknown, isFatal?: boolean) => void;

export interface ErrorUtilsLike {
  getGlobalHandler?(): GlobalErrorHandler | undefined;
  setGlobalHandler(handler: GlobalErrorHandler): void;
}

export interface RejectionTrackerOptions {
  allRejections: boolean;
  onUnhandled(id: number, rejection: unknown): void;
  onHandled(id: number): void;
}

export interface ErrorRuntime {
  errorUtils?: ErrorUtilsLike | undefined;
  trackRejections?: ((options: RejectionTrackerOptions) => void) | undefined;
  dev: boolean;
}

export interface ErrorSink {
  record(error: unknown, fatal: boolean): void;
  persistFatal(): Promise<void> | null;
  withoutConsoleCapture(fn: () => void): void;
}

const PERSIST_TIMEOUT_MS = 1000;

export function defaultErrorRuntime(): ErrorRuntime {
  const scope = globalThis as unknown as {
    ErrorUtils?: ErrorUtilsLike;
    HermesInternal?: { enablePromiseRejectionTracker?: (options: RejectionTrackerOptions) => void };
    __DEV__?: boolean;
  };
  const hermes = scope.HermesInternal;
  return {
    errorUtils: scope.ErrorUtils,
    trackRejections: hermes?.enablePromiseRejectionTracker ? (options) => hermes.enablePromiseRejectionTracker?.(options) : undefined,
    dev: scope.__DEV__ === true,
  };
}

export class ErrorHooks {
  private previous: GlobalErrorHandler | undefined;
  private active = false;
  private handlingFatal = false;

  constructor(
    private readonly runtime: ErrorRuntime,
    private readonly sink: ErrorSink,
  ) {}

  install(options: { rejections: boolean }): void {
    if (this.active) return;
    this.active = true;
    const utils = this.runtime.errorUtils;
    if (utils) {
      this.previous = utils.getGlobalHandler?.();
      utils.setGlobalHandler(this.handler);
    }
    if (options.rejections) this.trackRejections();
  }

  uninstall(): void {
    if (!this.active) return;
    this.active = false;
    const utils = this.runtime.errorUtils;
    if (utils && this.previous && utils.getGlobalHandler?.() === this.handler) utils.setGlobalHandler(this.previous);
  }

  private readonly handler: GlobalErrorHandler = (error, isFatal) => {
    const fatal = isFatal === true;
    if (!this.active) return this.forward(error, isFatal);
    this.record(error, fatal);
    if (!fatal || this.runtime.dev || this.handlingFatal) return this.forward(error, isFatal);
    const pending = this.sink.persistFatal();
    if (!pending) return this.forward(error, isFatal);
    this.handlingFatal = true;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      this.handlingFatal = false;
      this.forward(error, isFatal);
    };
    const timer = setTimeout(finish, PERSIST_TIMEOUT_MS);
    pending.then(finish, finish);
  };

  private record(error: unknown, fatal: boolean): void {
    try {
      this.sink.record(error, fatal);
    } catch {
      return;
    }
  }

  private forward(error: unknown, isFatal?: boolean): void {
    const previous = this.previous;
    if (previous) this.sink.withoutConsoleCapture(() => previous(error, isFatal));
  }

  private trackRejections(): void {
    this.runtime.trackRejections?.({
      allRejections: true,
      onUnhandled: (id, rejection) => {
        if (this.active) this.record(rejection, false);
        if (this.runtime.dev) this.forward(Object.assign(new Error(`Uncaught (in promise, id: ${id}): ${String(rejection)}`), { cause: rejection }), false);
      },
      onHandled: () => undefined,
    });
  }
}
