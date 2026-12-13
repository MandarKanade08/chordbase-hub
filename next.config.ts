import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // A full script-src policy is evaluated at M7 (hardening); these directives are safe today.
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // PGlite (dev/test database) ships WASM and must not be bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  // The Help page reads the member guide from the repository. It is built as a static page, so
  // the file is only needed at build time; this keeps it in the deployment as well, should the
  // page ever be rendered on request.
  outputFileTracingIncludes: { '/help': ['./docs/guides/usage.md'] },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
