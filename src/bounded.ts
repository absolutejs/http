import { AbsoluteHttpError, type AbsoluteHttpTransport } from './contracts';
export function bound(value: number, max = Number.MAX_SAFE_INTEGER) {
	if (!Number.isSafeInteger(value) || value < 1 || value > max)
		throw new AbsoluteHttpError(
			'not-configured',
			'Invalid HTTP response limit.'
		);
	return value;
}
const aborted = () => new AbsoluteHttpError('aborted', 'HTTP request aborted.');
/* Apart from aborted: callers rightly ignore their own cancellations, and a
 * server that stops answering must not look like one. */
const timedOut = () =>
	new AbsoluteHttpError('timeout', 'HTTP request timed out.');
const failed = () =>
	new AbsoluteHttpError('response', 'HTTP response could not be read.');
const discard = (r: Response) => {
	void r.body?.cancel().catch(() => {});
};

export async function send(
	transport: AbsoluteHttpTransport,
	request: Request,
	timeoutMs: number,
	limit: number
) {
	if (request.signal.aborted) throw aborted();
	const controller = new AbortController();
	let expired = false;
	const ended = () => (expired ? timedOut() : aborted());
	let stop: () => void = () => {};
	const abort = () => {
		if (!controller.signal.aborted) {
			controller.abort();
			stop();
		}
	};
	const timer = setTimeout(() => {
		expired = true;
		abort();
	}, timeoutMs);
	request.signal.addEventListener('abort', abort, { once: true });
	const finish = () => {
		clearTimeout(timer);
		request.signal.removeEventListener('abort', abort);
		stop = () => {};
	};
	let res: Response;
	try {
		const outbound = new Request(request, { signal: controller.signal });
		res = await new Promise<Response>((resolve, reject) => {
			stop = () => reject(ended());
			Promise.resolve(transport.fetch(outbound)).then((r) => {
				if (controller.signal.aborted) {
					if (r instanceof Response) discard(r);
					return;
				}
				resolve(r);
			}, reject);
		});
	} catch {
		finish();
		throw controller.signal.aborted
			? ended()
			: new AbsoluteHttpError('network', 'HTTP request failed.');
	}
	try {
		if (!(res instanceof Response)) throw failed();
		if (
			res.redirected ||
			res.type === 'opaqueredirect' ||
			[301, 302, 303, 307, 308].includes(res.status) ||
			(res.url && new URL(res.url).origin !== transport.origin)
		) {
			discard(res);
			throw new AbsoluteHttpError(
				'origin',
				'HTTP redirect or unexpected response origin.'
			);
		}
		if (!res.body) {
			finish();
			return res;
		}
		if (Number(res.headers.get('content-length')) > limit) {
			discard(res);
			throw failed();
		}
		const reader = res.body.getReader();
		let done = false,
			total = 0;
		const cancel = () => {
			done = true;
			finish();
			void reader.cancel().catch(() => {});
			controller.abort();
		};
		const stream = new ReadableStream<Uint8Array>({
			start(c) {
				stop = () => {
					if (!done) {
						cancel();
						c.error(ended());
					}
				};
				if (controller.signal.aborted) stop();
			},
			async pull(c) {
				try {
					const part = await reader.read();
					if (done) return;
					if (part.done) {
						done = true;
						finish();
						c.close();
						return;
					}
					if (
						!(part.value instanceof Uint8Array) ||
						(total += part.value.byteLength) > limit
					)
						throw failed();
					c.enqueue(part.value);
				} catch {
					if (!done) {
						cancel();
						c.error(failed());
					}
				}
			},
			cancel
		});
		const result = new Response(stream, {
			headers: res.headers,
			status: res.status,
			statusText: res.statusText
		});
		Object.defineProperties(result, {
			url: { value: res.url },
			type: { value: res.type }
		});
		return result;
	} catch (error) {
		finish();
		controller.abort();
		throw error instanceof AbsoluteHttpError ? error : failed();
	}
}
