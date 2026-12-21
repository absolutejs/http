import { snapshot, createWebHttpTransport } from './adapters';
import { AbsoluteHttpError, type AbsoluteHttpTransport } from './contracts';

type AbsoluteHttpTransportInstallation = {
	transport: AbsoluteHttpTransport;
};

type AbsoluteHttpRuntimeRegistry = {
	fallback?: AbsoluteHttpTransport;
	scope?: { getStore(): AbsoluteHttpTransport | undefined };
	installations: AbsoluteHttpTransportInstallation[];
};

const RUNTIME_REGISTRY = Symbol.for('@absolutejs/http/runtime/v1');
const registryHost = globalThis as { [key: symbol]: unknown };

const isRuntimeRegistry = (
	value: unknown
): value is AbsoluteHttpRuntimeRegistry =>
	typeof value === 'object' &&
	value !== null &&
	Array.isArray(Reflect.get(value, 'installations'));

const runtimeRegistry = (() => {
	const existing = registryHost[RUNTIME_REGISTRY];
	if (isRuntimeRegistry(existing)) return existing;
	const created: AbsoluteHttpRuntimeRegistry = { installations: [] };
	Object.defineProperty(registryHost, RUNTIME_REGISTRY, {
		configurable: false,
		enumerable: false,
		value: created,
		writable: false
	});

	return created;
})();

const fallbackTransport = () => {
	if (typeof location !== 'undefined' && location.origin)
		return createWebHttpTransport();
	throw new AbsoluteHttpError(
		'not-configured',
		'Absolute HTTP requires a request-scoped SSR transport outside a browser.'
	);
};

export const getAbsoluteHttpTransport = () =>
	(
		registryHost[
			Symbol.for('@absolutejs/http/ssr/v1')
		] as AbsoluteHttpRuntimeRegistry['scope']
	)?.getStore() ??
	runtimeRegistry.installations.at(-1)?.transport ??
	(runtimeRegistry.fallback ??= fallbackTransport());

export const installAbsoluteHttpTransport = (
	transport: AbsoluteHttpTransport
) => {
	const copy = snapshot(transport);
	if (copy.runtime === 'ssr')
		throw new AbsoluteHttpError(
			'not-configured',
			'Use a request-scoped client or withAbsoluteHttpTransport for SSR.'
		);
	const installation = { transport: copy };
	runtimeRegistry.installations.push(installation);

	return () => {
		const index = runtimeRegistry.installations.indexOf(installation);
		if (index >= 0) runtimeRegistry.installations.splice(index, 1);
	};
};
