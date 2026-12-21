import { snapshot } from './adapters';
import { bound, send } from './bounded';
import {
	AbsoluteHttpError,
	type AbsoluteHttpClient,
	type AbsoluteHttpClientOptions,
	type AbsoluteHttpJsonRequestOptions,
	type AbsoluteHttpRequestOptions,
	type AbsoluteHttpTransport
} from './contracts';
import { getAbsoluteHttpTransport } from './runtime';
import { resolveAbsoluteHttpUrl } from './url';

const forbiddenCredentialHeaders = new Set([
	'authorization',
	'cookie',
	'host',
	'cookie2',
	'proxy-authorization'
]);

const transportFor = (configured?: AbsoluteHttpTransport) =>
	configured ?? getAbsoluteHttpTransport();

const safeHeaders = (input?: HeadersInit) => {
	const headers = new Headers(input);
	for (const name of forbiddenCredentialHeaders) {
		if (headers.has(name))
			throw new AbsoluteHttpError(
				'origin',
				`Absolute HTTP owns the ${name} credential header for trusted transports.`
			);
	}

	return headers;
};

const requestFor = (
	target: RequestInfo | URL,
	options: AbsoluteHttpRequestOptions | undefined,
	transport: AbsoluteHttpTransport
) => {
	const source = target instanceof Request ? target : undefined;
	const requestedUrl: string | URL = source
		? source.url
		: (target as string | URL);
	const url = resolveAbsoluteHttpUrl(requestedUrl, transport.origin);
	const headers = safeHeaders(options?.headers ?? source?.headers);

	return new Request(source ?? url, {
		...options,
		credentials: transport.runtime === 'web' ? 'same-origin' : 'omit',
		headers,
		redirect: 'error'
	});
};

const requireOk = (response: Response) => {
	if (!response.ok) {
		void response.body?.cancel().catch(() => {});
		throw new AbsoluteHttpError(
			'http',
			'HTTP request failed with status ' + response.status + '.',
			{ status: response.status }
		);
	}
	return response;
};
const readText = async (response: Response) => {
	try {
		return await response.text();
	} catch (error) {
		if (error instanceof AbsoluteHttpError) throw error;
		throw new AbsoluteHttpError('response', 'HTTP response could not be read.');
	}
};
const parseJson = async <T>(response: Response): Promise<T> => {
	const text = await readText(response);
	if (text === '') return undefined as T;
	try {
		return JSON.parse(text) as T;
	} catch {
		throw new AbsoluteHttpError(
			'response',
			'HTTP response is not valid JSON.',
			{
				status: response.status
			}
		);
	}
};

const jsonOptions = (
	method: string,
	body: unknown,
	options: AbsoluteHttpRequestOptions | undefined
) => {
	let headers: Headers;
	try {
		headers = new Headers(options?.headers);
	} catch {
		throw new AbsoluteHttpError('body', 'Invalid HTTP headers.');
	}
	if (body !== undefined && !headers.has('content-type'))
		headers.set('content-type', 'application/json');
	let encoded: BodyInit | undefined;
	try {
		encoded = body === undefined ? undefined : JSON.stringify(body);
		if (body !== undefined && encoded === undefined) throw new Error();
	} catch {
		throw new AbsoluteHttpError('body', 'HTTP body is not JSON serializable.');
	}

	return encoded === undefined
		? { ...options, headers, method }
		: { ...options, body: encoded, headers, method };
};

export const createAbsoluteHttpClient = (
	options: AbsoluteHttpClientOptions = {}
): AbsoluteHttpClient => {
	const configured =
		options.transport === undefined ? undefined : snapshot(options.transport);
	const timeout = bound(
		options.timeoutMs === undefined ? 30000 : options.timeoutMs,
		2147483647
	);
	const bytes = bound(
		options.maxResponseBytes === undefined ? 10485760 : options.maxResponseBytes
	);
	const fetchTrusted = async (
		input: RequestInfo | URL,
		init?: AbsoluteHttpRequestOptions
	) => {
		const transport = transportFor(configured);
		let request: Request;
		try {
			request = requestFor(input, init, transport);
		} catch (error) {
			if (error instanceof AbsoluteHttpError) throw error;
			throw new AbsoluteHttpError('body', 'Invalid HTTP request.');
		}
		return send(transport, request, timeout, bytes);
	};

	const request = (
		target: string | URL,
		requestOptions?: AbsoluteHttpRequestOptions
	) => fetchTrusted(target, requestOptions);
	const json = async <T>(
		target: string | URL,
		requestOptions?: AbsoluteHttpRequestOptions
	) => parseJson<T>(requireOk(await request(target, requestOptions)));
	const jsonMethod = <T>(
		method: string,
		target: string | URL,
		body: unknown,
		requestOptions?: AbsoluteHttpRequestOptions
	) => json<T>(target, jsonOptions(method, body, requestOptions));

	return {
		delete: <T>(
			target: string | URL,
			requestOptions?: AbsoluteHttpJsonRequestOptions
		) => {
			const { body, ...optionsWithoutBody } = requestOptions ?? {};
			return jsonMethod<T>('DELETE', target, body, optionsWithoutBody);
		},
		fetch: fetchTrusted,
		get: <T>(
			target: string | URL,
			requestOptions?: AbsoluteHttpRequestOptions
		) => json<T>(target, { ...requestOptions, method: 'GET' }),
		json,
		origin: () => transportFor(configured).origin,
		patch: <T>(
			target: string | URL,
			body?: unknown,
			requestOptions?: AbsoluteHttpRequestOptions
		) => jsonMethod<T>('PATCH', target, body, requestOptions),
		post: <T>(
			target: string | URL,
			body?: unknown,
			requestOptions?: AbsoluteHttpRequestOptions
		) => jsonMethod<T>('POST', target, body, requestOptions),
		put: <T>(
			target: string | URL,
			body?: unknown,
			requestOptions?: AbsoluteHttpRequestOptions
		) => jsonMethod<T>('PUT', target, body, requestOptions),
		request,
		text: async (
			target: string | URL,
			requestOptions?: AbsoluteHttpRequestOptions
		) => readText(requireOk(await request(target, requestOptions)))
	};
};

export const http = createAbsoluteHttpClient();
