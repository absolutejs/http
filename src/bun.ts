import { AsyncLocalStorage } from 'node:async_hooks';
import { snapshot } from './adapters';
import { AbsoluteHttpError, type AbsoluteHttpTransport } from './contracts';
const key = Symbol.for('@absolutejs/http/ssr/v1');
const host = globalThis as typeof globalThis & {
	[key]: AsyncLocalStorage<AbsoluteHttpTransport>;
};
if (!host[key])
	Object.defineProperty(host, key, {
		value: new AsyncLocalStorage<AbsoluteHttpTransport>()
	});
export function withAbsoluteHttpTransport<T>(
	transport: AbsoluteHttpTransport,
	run: () => T
): T {
	const copy = snapshot(transport);
	if (copy.runtime !== 'ssr')
		throw new AbsoluteHttpError(
			'not-configured',
			'Request scope requires an SSR transport.'
		);
	return host[key].run(copy, run);
}
