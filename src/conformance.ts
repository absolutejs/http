import { snapshot } from './adapters';
import { createAbsoluteHttpClient } from './client';
import type { AbsoluteHttpTransport } from './contracts';

export type AbsoluteHttpConformanceHarness = {
	/** Explicit opt-in. The provider must be wired to a controlled fixture. */
	exerciseProvider?: boolean;
	inspect(request: Request): Promise<void> | void;
	transport: AbsoluteHttpTransport;
};

export const inspectAbsoluteHttpConformance = async (
	harness: AbsoluteHttpConformanceHarness
) => {
	const issues: string[] = [];
	const transport = snapshot(harness.transport);
	const client = createAbsoluteHttpClient({
		transport: {
			...transport,
			fetch: async (input, init) => {
				const request = new Request(input, init);
				await harness.inspect(request.clone());
				if (harness.exerciseProvider === true) return transport.fetch(request);
				return new Response(JSON.stringify({ ok: true }), {
					headers: { 'content-type': 'application/json' }
				});
			}
		}
	});
	try {
		const response = await client.get<{ ok: boolean }>('/conformance?value=1');
		if (response.ok !== true) issues.push('JSON response did not round-trip');
	} catch {
		issues.push('HTTP round trip failed');
	}
	try {
		const other =
			transport.origin === 'https://attacker.invalid'
				? 'https://other.invalid'
				: 'https://attacker.invalid';
		await client.get(other + '/conformance');
		issues.push('cross-origin request was not rejected');
	} catch {
		// Expected.
	}
	try {
		await client.get('/conformance', {
			headers: { authorization: 'Bearer application-owned' }
		});
		issues.push('application authorization header was not rejected');
	} catch {
		// Expected.
	}

	return issues;
};

export const assertAbsoluteHttpConformance = async (
	harness: AbsoluteHttpConformanceHarness
) => {
	const issues = await inspectAbsoluteHttpConformance(harness);
	if (issues.length > 0)
		throw new Error(`HTTP transport conformance failed: ${issues.join('; ')}`);
};
