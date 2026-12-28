import {
  APP_PRIVILEGES,
  APP_SCHEME,
  type AppProtocolDeps,
  createAppProtocolHandler,
} from './app-protocol.ts';

/** The part of Electron's `protocol` module that sets the scheme up. */
export interface AppProtocolApi {
  registerSchemesAsPrivileged(
    schemes: { scheme: string; privileges: typeof APP_PRIVILEGES }[],
  ): void;
  handle(scheme: string, handler: (request: Request) => Promise<Response>): void;
}

/**
 * Declares the scheme. Electron only accepts this before the app is ready.
 * The privileges are the three in APP_PRIVILEGES; the page's CSP is never bypassed.
 */
export function registerAppScheme(protocol: Pick<AppProtocolApi, 'registerSchemesAsPrivileged'>) {
  protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: APP_PRIVILEGES }]);
}

/** Serves the scheme from the renderer folder; call it once the app is ready, before any window. */
export function serveAppScheme(protocol: Pick<AppProtocolApi, 'handle'>, deps: AppProtocolDeps) {
  protocol.handle(APP_SCHEME, createAppProtocolHandler(deps));
}
