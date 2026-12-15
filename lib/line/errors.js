/** A business rule rejected the notification (missing fields, unchanged assignee, bad URL…). HTTP 422. */
export class NotificationRuleError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'NotificationRuleError';
    this.status = 422;
    if (details !== undefined) this.details = details;
  }
}

/** Event key not in the registry. HTTP 400. */
export class UnknownEventError extends Error {
  constructor(event) {
    super(`Unknown event: ${String(event)}`);
    this.name = 'UnknownEventError';
    this.status = 400;
  }
}

/** Event is registered but its template is not built yet. HTTP 501. */
export class NotImplementedEventError extends Error {
  constructor(event) {
    super(`Event ${event} is not implemented yet`);
    this.name = 'NotImplementedEventError';
    this.status = 501;
  }
}
