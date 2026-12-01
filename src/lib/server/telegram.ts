import { readEnv } from '$lib/server/payments';

type PlatformEnv = Record<string, unknown> | undefined;

/**
 * Envía un aviso al chat de Telegram configurado (Bot API: gratis y sin límites prácticos
 * para este volumen). Si no está configurado, no hace nada. Nunca lanza: un fallo de
 * Telegram no debe afectar el registro del pago.
 */
export async function notificarTelegram(html: string, platformEnv?: PlatformEnv): Promise<void> {
	const token = readEnv('TELEGRAM_BOT_TOKEN', platformEnv);
	const chatId = readEnv('TELEGRAM_CHAT_ID', platformEnv);
	if (!token || !chatId) return;

	try {
		const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				chat_id: chatId,
				text: html,
				parse_mode: 'HTML',
				disable_web_page_preview: true
			}),
			signal: AbortSignal.timeout(5000)
		});
		if (!res.ok) console.error('Error enviando aviso a Telegram:', res.status, await res.text());
	} catch (err) {
		console.error('Error enviando aviso a Telegram:', err);
	}
}

export function escaparHtml(s: string) {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
