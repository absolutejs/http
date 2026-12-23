import { expect, test } from 'bun:test';
import {
	createAbsoluteHttpClient,
	createAbsoluteHttpTransport,
	http,
	installAbsoluteHttpTransport
} from '../src';
import { withAbsoluteHttpTransport } from '../src/bun';
import { inspectAbsoluteHttpConformance } from '../src/conformance';
const ssr = (name: string, fetch = async () => new Response(name)) =>
	createAbsoluteHttpTransport({
		origin: 'https://' + name + '.invalid',
		runtime: 'ssr',
		fetch
	});
test('isolates concurrent and nested scopes across await and exceptions', async () => {
	expect(() => installAbsoluteHttpTransport(ssr('a'))).toThrow();
	await Promise.all(
		['a', 'b'].map((name) =>
			withAbsoluteHttpTransport(ssr(name), async () => {
				await Bun.sleep(3);
				expect(() =>
					withAbsoluteHttpTransport(ssr('nested'), () => {
						throw Error();
					})
				).toThrow();
				expect(await http.text('/')).toBe(name);
			})
		)
	);
	expect(() => http.origin()).toThrow();
});
test('response bounds include raw body, status and provider errors are safe', async () => {
	for (const fetch of [
		async () => {
			throw Error('PRIVATE');
		},
		async () => new Response('PRIVATE'),
		async () => new Response('PRIVATE', { status: 403 }),
		async () => new Response(null, { status: 302 })
	]) {
		const client = createAbsoluteHttpClient({
			transport: ssr('a', fetch),
			maxResponseBytes: 4
		});
		const err = await client.json('/?PRIVATE').catch((e) => e);
		expect(err).toHaveProperty('code');
		expect(JSON.stringify(err)).not.toContain('PRIVATE');
	}
	for (const limit of [0, NaN, -1, 1.5, Infinity])
		expect(() => createAbsoluteHttpClient({ timeoutMs: limit })).toThrow();
	const client = createAbsoluteHttpClient({
		transport: ssr('a', async () => new Response('12345')),
		maxResponseBytes: 4
	});
	await expect((await client.request('/')).text()).rejects.toThrow();
	await expect(client.fetch('blob:https://a.invalid/id')).rejects.toThrow();
});
test('timeout covers uncooperative fetch, streaming and caller cancellation', async () => {
	let cancelled = false;
	const stream = () =>
		new Response(
			new ReadableStream({
				cancel() {
					cancelled = true;
				}
			})
		);
	const client = createAbsoluteHttpClient({
		transport: ssr('a', async () => stream()),
		timeoutMs: 30
	});
	await expect((await client.fetch('/')).text()).rejects.toMatchObject({
		code: 'timeout'
	});
	expect(cancelled).toBe(true);
	const c = new AbortController();
	const raw = await client.fetch('/', { signal: c.signal });
	c.abort('PRIVATE');
	await expect(raw.text()).rejects.toMatchObject({ code: 'aborted' });
	await expect(
		createAbsoluteHttpClient({
			transport: ssr('a', () => new Promise<Response>(() => {})),
			timeoutMs: 20
		}).get('/')
	).rejects.toMatchObject({
		code: 'timeout',
		message: 'HTTP request timed out.'
	});
	const caller = new AbortController();
	const pending = createAbsoluteHttpClient({
		transport: ssr('a', () => new Promise<Response>(() => {})),
		timeoutMs: 5000
	}).get('/', { signal: caller.signal });
	caller.abort('PRIVATE');
	await expect(pending).rejects.toMatchObject({ code: 'aborted' });
});
test('controlled provider conformance actually invokes the provider', async () => {
	let n = 0;
	const transport = ssr('a', async () => {
		n++;
		return Response.json({ ok: false });
	});
	expect(
		await inspectAbsoluteHttpConformance({
			transport,
			inspect() {},
			exerciseProvider: true
		})
	).toHaveLength(1);
	expect(n).toBe(1);
});
