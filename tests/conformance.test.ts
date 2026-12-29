import { expect, test } from 'bun:test';
import { assertAbsoluteHttpConformance } from '../src/conformance';
import { createTestHttpTransport } from '../src/testing';

test('test transport passes shared conformance', async () => {
	const observed: Request[] = [];
	const transport = createTestHttpTransport({
		handler: () => Response.json({ ok: true })
	});
	await assertAbsoluteHttpConformance({
		inspect: (request) => {
			observed.push(request);
		},
		transport
	});
	expect(observed).toHaveLength(1);
	expect(observed[0]?.url).toBe('https://absolute.test/conformance?value=1');
});

test('conformance preserves class transport accessors and receiver', async () => {
	class Fixture {
		#calls = 0;
		get origin() {
			return 'https://fixture.invalid';
		}
		get runtime() {
			return 'test' as const;
		}
		async fetch() {
			this.#calls++;
			return Response.json({ ok: true });
		}
		get calls() {
			return this.#calls;
		}
	}
	const transport = new Fixture();
	await assertAbsoluteHttpConformance({
		transport,
		exerciseProvider: true,
		inspect() {}
	});
	expect(transport.calls).toBe(1);
});
test('the negative control stays cross-origin even if a fixture uses its hostname', async () => {
	let calls = 0;
	const transport = createTestHttpTransport({
		origin: 'https://attacker.invalid/',
		handler: () => {
			calls++;
			return Response.json({ ok: true });
		}
	});
	await assertAbsoluteHttpConformance({
		transport,
		exerciseProvider: true,
		inspect() {}
	});
	expect(calls).toBe(1);
});
