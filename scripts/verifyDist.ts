import { exists } from 'node:fs/promises';

const entries = [
	'bun',
	'index',
	'conformance',
	'runtime',
	'ssr',
	'testing',
	'web'
];

for (const entry of entries) {
	for (const extension of ['js', 'd.ts']) {
		const path = `dist/${entry}.${extension}`;
		if (!(await exists(path))) throw new Error(`Missing ${path}`);
	}
}

const modulePath = '../dist/index.js';
const module = await import(modulePath);
if (typeof module.http?.get !== 'function')
	throw new Error('Published index does not expose http.get().');

console.log('Verified @absolutejs/http distribution entries.');

const scopePath='../dist/bun.js';
const {withAbsoluteHttpTransport}=await import(scopePath);
await Promise.all(['a','b'].map(name=>withAbsoluteHttpTransport(
 module.createAbsoluteHttpTransport({origin:'https://'+name+'.invalid',runtime:'ssr',fetch:async()=>new Response(name)}),
 async()=>{await Bun.sleep(3);if(await module.http.text('/')!==name)throw Error('Request scope mismatch')}
)));
