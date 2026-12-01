import type { Handle } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { validarSesion } from '$lib/server/auth';
import { verificarTokenAccess } from '$lib/server/access';
import { readEnv } from '$lib/server/payments';

// Cabeceras de seguridad baratas (no cuestan CPU apreciable ni lecturas a D1)
const CABECERAS_SEGURIDAD: Record<string, string> = {
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
	'Strict-Transport-Security': 'max-age=31536000'
};

function texto(cuerpo: string, status: number) {
	return new Response(cuerpo, {
		status,
		headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
	});
}

/**
 * /dashboard lo protege Cloudflare Zero Trust, pero solo en el dominio donde está configurado.
 * Aquí se exige además el JWT que Access agrega a cada petición, para que el dashboard no quede
 * abierto en *.workers.dev, en las URLs de preview ni si alguien cambia la regla de Access.
 */
async function accesoDashboard(event: Parameters<Handle>[0]['event']): Promise<Response | null> {
	if (dev) return null;

	const env = event.platform?.env;
	const equipo = readEnv('CF_ACCESS_TEAM_DOMAIN', env);
	const aud = readEnv('CF_ACCESS_AUD', env);
	if (!equipo || !aud) {
		console.error('Falta configurar CF_ACCESS_TEAM_DOMAIN y CF_ACCESS_AUD: dashboard bloqueado.');
		return texto(
			'Dashboard bloqueado: falta configurar la verificación de Cloudflare Access.',
			503
		);
	}

	const token =
		event.request.headers.get('cf-access-jwt-assertion') ?? event.cookies.get('CF_Authorization');
	if (!token || !(await verificarTokenAccess(token, equipo, aud))) {
		return texto('Acceso denegado.', 403);
	}
	return null;
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.usuario = null;
	const esDashboard = event.url.pathname.startsWith('/dashboard');

	if (esDashboard) {
		const bloqueo = await accesoDashboard(event);
		if (bloqueo) return bloqueo;
	} else {
		const d1 = event.platform?.env?.therapist_db;
		if (d1) {
			try {
				event.locals.usuario = await validarSesion(d1, event.cookies);
			} catch (err) {
				console.error('Error validando la sesión:', err);
			}
		}
	}

	const response = await resolve(event);
	try {
		for (const [k, v] of Object.entries(CABECERAS_SEGURIDAD)) {
			if (!response.headers.has(k)) response.headers.set(k, v);
		}
		// Páginas privadas (dashboard o con sesión) nunca deben quedar en cachés compartidas
		if (esDashboard || event.locals.usuario) {
			response.headers.set('Cache-Control', 'private, no-store');
		}
	} catch {
		// Algunas respuestas (p. ej. de fetch) tienen cabeceras inmutables
	}
	return response;
};
