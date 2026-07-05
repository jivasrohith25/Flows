/**
 * Authentication plugin for Flows API.
 *
 * Adds `request.authenticate` hook and `request.user` decoration
 * so every protected route can call `await request.authenticate()`
 * and then read `request.user` (JWT payload).
 *
 * Reads the JWT from:
 *   1. Cookie `flows_token` (preferred — browser use)
 *   2. Authorization: Bearer <token> header (API / CLI use)
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { verifyJwt, type JwtPayload } from '../crypto.js';
import { AuthenticationError } from '../errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Decoded JWT payload. Set AFTER calling `await authenticate()`. */
    user: JwtPayload;
    /** Verify the request carries a valid JWT, then set `request.user`. */
    authenticate(): Promise<void>;
  }
}

async function authPlugin(fastify: FastifyInstance) {
  fastify.decorateRequest('user', null as unknown as JwtPayload);

  fastify.decorateRequest('authenticate', async function (this: FastifyRequest) {
    let token: string | undefined;

    // 1. Try cookie first
    const cookieToken = this.cookies?.flows_token;
    if (cookieToken) {
      token = cookieToken;
    }

    // 2. Fallback to Authorization header
    if (!token) {
      const authHeader = this.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        token = authHeader.slice(7);
      }
    }

    if (!token) {
      throw new AuthenticationError('No authentication token provided');
    }

    try {
      this.user = verifyJwt(token);
    } catch {
      throw new AuthenticationError('Invalid or expired token');
    }
  });
}

export default fp(authPlugin, {
  name: 'auth',
  dependencies: ['@fastify/cookie'],
});
