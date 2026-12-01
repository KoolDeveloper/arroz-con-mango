import { json } from '@sveltejs/kit';
import { procesarPagoMercadoPago, readEnv } from '$lib/server/payments';

/**
 * Firma x-signature de Mercado Pago (HMAC-SHA256 con la "clave secreta" de Webhooks).
 * Plantilla oficial: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" (se omiten las partes
 * que no vengan). Un webhook falso se descarta sin gastar una llamada a la API de MP.
 */
async function firmaValida(request: Request, dataId: string, secreto: string): Promise<boolean> {
	const cabecera = request.headers.get('x-signature') ?? '';
	const partes = Object.fromEntries(
		cabecera.split(',').map((p) => p.trim().split('=', 2) as [string, string])
	);
	const ts = partes.ts;
	const v1 = partes.v1?.toLowerCase();
	if (!ts || !v1) return false;

	const requestId = request.headers.get('x-request-id');
	const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
	const manifiesto =
		(id ? `id:${id};` : '') + (requestId ? `request-id:${requestId};` : '') + `ts:${ts};`;

	const clave = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secreto),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const mac = await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(manifiesto));
	const esperado = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');

	if (esperado.length !== v1.length) return false;
	let diff = 0;
	for (let i = 0; i < esperado.length; i++) diff |= esperado.charCodeAt(i) ^ v1.charCodeAt(i);
	return diff === 0;
}

export const POST = async ({ request, platform, url }) => {
	const d1 = platform?.env?.therapist_db;
	const mpToken = readEnv('MP_ACCESS_TOKEN', platform?.env);
	if (!d1 || !mpToken) return json({ error: 'Configuración incompleta' }, { status: 500 });

	// Mercado Pago puede enviar el ID por query params o en el body JSON
	const body = await request.json().catch(() => ({}));
	const type = url.searchParams.get('type') || url.searchParams.get('topic') || body.type;
	const paymentId = url.searchParams.get('data.id') || url.searchParams.get('id') || body?.data?.id;

	// Solo procesamos eventos de tipo payment con un ID numérico (así son los de MP)
	if (type !== 'payment' || !paymentId || !/^\d{1,20}$/.test(String(paymentId))) {
		return json({ received: true });
	}

	const secreto = readEnv('MP_WEBHOOK_SECRET', platform?.env);
	if (secreto && !(await firmaValida(request, String(paymentId), secreto))) {
		return json({ error: 'Firma inválida' }, { status: 401 });
	}

	// Se consulta la API de MP para verificar el pago (cita o taller según external_reference)
	try {
		await procesarPagoMercadoPago(d1, String(paymentId), platform?.env);
	} catch (err) {
		console.error('Error procesando webhook de MP:', err);
		return json({ error: 'No se pudo verificar el pago en MP' }, { status: 400 });
	}

	return json({ success: true });
};
