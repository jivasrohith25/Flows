/**
 * Custom error classes for Flows API.
 * Every error includes a user-facing message + machine-readable code
 * for consistent error handling across the API.
 */

export class FlowsError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number = 500,
    code: string = 'INTERNAL_ERROR',
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'FlowsError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class AuthenticationError extends FlowsError {
  constructor(message: string = 'Authentication required') {
    super(message, 401, 'AUTHENTICATION_REQUIRED');
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends FlowsError {
  constructor(message: string = 'Permission denied') {
    super(message, 403, 'PERMISSION_DENIED');
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends FlowsError {
  constructor(resource: string, id?: string) {
    const msg = id ? `${resource} with id '${id}' not found` : `${resource} not found`;
    super(msg, 404, 'NOT_FOUND', { resource, id });
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends FlowsError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 400, 'VALIDATION_ERROR', details);
    this.name = 'ValidationError';
  }
}

export class ConflictError extends FlowsError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT');
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends FlowsError {
  constructor(retryAfter?: number) {
    super('Rate limit exceeded. Please try again later.', 429, 'RATE_LIMIT_EXCEEDED', {
      retryAfter,
    });
    this.name = 'RateLimitError';
  }
}

export class WebhookVerificationError extends FlowsError {
  constructor(message: string = 'Webhook signature verification failed') {
    super(message, 401, 'WEBHOOK_VERIFICATION_FAILED');
    this.name = 'WebhookVerificationError';
  }
}

export class BuildError extends FlowsError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 500, 'BUILD_ERROR', details);
    this.name = 'BuildError';
  }
}

export class DeployError extends FlowsError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 500, 'DEPLOY_ERROR', details);
    this.name = 'DeployError';
  }
}

export class ExternalServiceError extends FlowsError {
  constructor(service: string, message: string) {
    super(`${service}: ${message}`, 502, 'EXTERNAL_SERVICE_ERROR', { service });
    this.name = 'ExternalServiceError';
  }
}
