/**
 * Verificación del JWT de Cloudflare Access (Zero Trust).
 *
 * Access solo protege el dominio donde está configurado. Si el Worker responde también en
 * otra URL (*.workers.dev, previews), el dashboard quedaría abierto. Verificando el token
 * aquí, el dashboard solo responde a peticiones que de verdad pasaron por Access.
 *
 * Coste: una firma RS256 con WebCrypto nativo (~0,1 ms de CPU). Las claves públicas se piden
 * una vez por isolate y se guardan en memoria.
 */

type Payload = { aud?: string | string[]; iss?: string; exp?: number; nbf?: number };

const TTL_CLAVES_MS = 60 * 60 * 1000;
let cache: { equipo: string; claves: Map<string, CryptoKey>; hasta: number } | null = null;

/** "miequipo" | "miequipo.cloudflareaccess.com" | "https://..." → "https://miequipo.cloudflareaccess.com" */
export function normalizarEquipo(valor: string): string {
	let v = valor.trim().replace(/\/+$/, '');
	if (!v.includes('.')) v = `${v}.cloudflareaccess.com`;
	if (!/^https:\/\//.test(v)) v = `https://${v.replace(/^http:\/\//, '')}`;
	return v;
}

function base64url(s: string): Uint8Array<ArrayBuffer> {
	const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
	const bin = atob(b64);
	const out = new Uint8Array(new ArrayBuffer(bin.length));
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

function json<T>(parte: string): T {
	return JSON.parse(new TextDecoder().decode(base64url(parte)));
}

async function clavesDe(equipo: string, forzar = false): Promise<Map<string, CryptoKey>> {
	if (!forzar && cache && cache.equipo === equipo && cache.hasta > Date.now()) return cache.claves;

	const res = await fetch(`${equipo}/cdn-cgi/access/certs`);
	if (!res.ok) throw new Error(`No se pudieron obtener las claves de Access (${res.status})`);
	const { keys } = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };

	const claves = new Map<string, CryptoKey>();
	for (const jwk of keys) {
		if (jwk.kty !== 'RSA') continue;
		claves.set(
			jwk.kid,
			await crypto.subtle.importKey(
				'jwk',
				jwk,
				{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
				false,
				['verify']
			)
		);
	}
	cache = { equipo, claves, hasta: Date.now() + TTL_CLAVES_MS };
	return claves;
}

/** true si el token es un JWT de Access válido, vigente y emitido para esta aplicación. */
export async function verificarTokenAccess(
	token: string,
	equipoConfig: string,
	aud: string
): Promise<boolean> {
	try {
		const partes = token.split('.');
		if (partes.length !== 3) return false;
		const [h, p, firma] = partes;

		const header = json<{ alg?: string; kid?: string }>(h);
		if (header.alg !== 'RS256' || !header.kid) return false;

		const equipo = normalizarEquipo(equipoConfig);
		const payload = json<Payload>(p);
		const ahora = Math.floor(Date.now() / 1000);
		const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
		if (!auds.includes(aud)) return false;
		if (payload.iss !== equipo) return false;
		if (!payload.exp || payload.exp < ahora) return false;
		if (payload.nbf && payload.nbf > ahora + 60) return false;

		// Si Access rotó las claves, se vuelven a pedir una vez
		let clave = (await clavesDe(equipo)).get(header.kid);
		if (!clave) clave = (await clavesDe(equipo, true)).get(header.kid);
		if (!clave) return false;

		return await crypto.subtle.verify(
			'RSASSA-PKCS1-v1_5',
			clave,
			base64url(firma),
			new TextEncoder().encode(`${h}.${p}`)
		);
	} catch (err) {
		console.error('Error verificando el token de Access:', err);
		return false;
	}
}
