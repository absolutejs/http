import { AbsoluteHttpError } from './contracts';
import type {
	AbsoluteHttpFetch,
	AbsoluteHttpRuntime,
	AbsoluteHttpTransport
} from './contracts';
import { normalizeAbsoluteHttpOrigin } from './url';

export type CreateAbsoluteHttpTransportOptions = {
	fetch?: AbsoluteHttpFetch;
	origin: string;
	runtime: AbsoluteHttpRuntime;
};

export const createAbsoluteHttpTransport = ({
	fetch: fetchImpl = globalThis.fetch,
	origin,
	runtime
}: CreateAbsoluteHttpTransportOptions): AbsoluteHttpTransport => {
	if (
		typeof fetchImpl !== 'function' ||
		!['native', 'web', 'ssr', 'test'].includes(runtime)
	)
		throw new AbsoluteHttpError('not-configured', 'Invalid transport.');
	return Object.freeze({
		fetch: fetchImpl,
		origin: normalizeAbsoluteHttpOrigin(origin),
		runtime
	});
};
export function snapshot(transport: AbsoluteHttpTransport) {
	if (
		typeof transport?.origin !== 'string' ||
		typeof transport.fetch !== 'function'
	)
		throw new AbsoluteHttpError('not-configured', 'Invalid transport.');
	return createAbsoluteHttpTransport({
		origin: transport.origin,
		runtime: transport.runtime,
		fetch: transport.fetch.bind(transport)
	});
}

export const createWebHttpTransport = (
	options: {
		fetch?: AbsoluteHttpFetch;
		origin?: string;
	} = {}
) => {
	const origin = options.origin ?? globalThis.location?.origin;
	if (!origin)
		throw new TypeError(
			'The web HTTP transport requires a browser origin or explicit origin.'
		);

	return createAbsoluteHttpTransport({
		...(options.fetch ? { fetch: options.fetch } : {}),
		origin,
		runtime: 'web'
	});
};

export const createSsrHttpTransport = (options: {
	fetch?: AbsoluteHttpFetch;
	origin: string;
}) =>
	createAbsoluteHttpTransport({
		...(options.fetch ? { fetch: options.fetch } : {}),
		origin: options.origin,
		runtime: 'ssr'
	});
