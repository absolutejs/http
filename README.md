# @absolutejs/http

Provider-neutral, origin-locked HTTP for AbsoluteJS applications.

```ts
import { http } from '@absolutejs/http';

const orders = await http.get<Order[]>('/api/orders');
await http.post('/api/orders', { sku: 'absolute-shirt', quantity: 1 });
```

Application code stays the same across browser, PWA, and Capacitor builds. The
browser transport uses same-origin HTTP-only cookies. AbsoluteJS installs the
Capacitor transport with the native Auth client's renewable bearer credential;
tokens never enter page code.

## Security contract

- Relative URLs resolve against one configured application origin.
- Absolute URLs must match that exact origin.
- HTTPS is required outside loopback development.
- Application-provided `Authorization`, `Cookie`, and `Proxy-Authorization`
  headers are rejected. The runtime provider owns credentials.
- Redirect following is disabled for trusted requests, preventing a server
  redirect from becoming a credential or request-body forwarding channel.
- Errors report a category and optional status. Provider messages, URLs and response bodies are omitted.

Use `http.request()` when you need a raw `Response`, `http.text()` for text, and
`http.json()` or the method helpers for JSON. `@absolutejs/sync` remains the
durable local-first API; ordinary HTTP is connected-first.

Type parameters describe the decoded result at the call site. For end-to-end
route inference, pass `http.fetch` into the Elysia Eden client used by your
application so Eden retains the server route types while AbsoluteJS owns the
runtime transport.

## Explicit transports

Create a client per server request with a trusted application origin.

```ts
import { createAbsoluteHttpClient } from '@absolutejs/http';
import { createSsrHttpTransport } from '@absolutejs/http/ssr';

const http = createAbsoluteHttpClient({
	transport: createSsrHttpTransport({
		origin: 'https://app.example.com'
	})
});
```

Tests can use `createTestHttpTransport()` from `@absolutejs/http/testing`.

## Migration to 0.1

Upgrade all consumers in a realm together. The installation registry is versioned.
Global SSR installation is rejected. On Bun, use the shared client within the
async lifetime of one request. Keep detached background work outside this scope.

```ts
import { http } from '@absolutejs/http'
import { createSsrHttpTransport } from '@absolutejs/http/ssr'
import { withAbsoluteHttpTransport } from '@absolutejs/http/bun'

const transport = createSsrHttpTransport({ origin: 'https://app.example.com' })
const orders = await withAbsoluteHttpTransport(transport, () => http.get('/api/orders'))
```

All response bodies including raw streams default to 10 MiB and a 30 second
deadline from dispatch. Configure positive integer `maxResponseBytes` and
`timeoutMs` on `createAbsoluteHttpClient` for larger or longer streams.
Consume or cancel raw bodies promptly. Provider cancellation is cooperative.
A timeout does not establish whether a write succeeded.

Custom fetch implementations must honor the supplied Request, including
redirect mode and signal. A rejected redirected response cannot undo an
earlier provider action. Conformance is offline by default. Only set
`exerciseProvider: true` on a controlled test transport that serves
`GET /conformance?value=1` with JSON `{"ok":true}`. Never use production
credentials for the test.

## Health

`@absolutejs/http` has no health checks: it runs in the browser, PWA, Capacitor
and SSR, where a failure belongs to the caller. Every failure is an
`AbsoluteHttpError` with a `code`: `network`, `http` (with `status`),
`response`, `origin`, `body`, `not-configured`, `aborted` or `timeout`. Since
0.2, `timeout` means the request ran past `timeoutMs` (default 30 seconds) and
`aborted` means the caller cancelled it, so a server that stops answering no
longer looks like a cancellation that callers rightly ignore. Report failures
from the browser with `@absolutejs/errors` to see them on a dashboard.
