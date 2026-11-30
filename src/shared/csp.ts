export function rendererCsp(dev: boolean): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    `connect-src 'self'${dev ? ' ws://localhost:*' : ''}`,
    "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
  ].join('; ')
}
