/**
 * Límites de un taller. Compartidos entre el editor (contador) y el servidor (validación).
 *
 * El de `contenido` (por paso) sale de la CPU, no del espacio: el HTML se renderiza al guardar
 * y el plan gratuito de Cloudflare da 10 ms por request. Medido: ~1 ms por KB de Markdown, así
 * que 8 000 caracteres dejan margen. Un taller largo se divide en pasos, cada uno se guarda
 * por separado. Con un plan de pago (30 s de CPU) se puede subir mucho: el techo real pasa a
 * ser la fila de D1 (2 MB entre `contenido` y `contenido_html`, que pesa ~2,5× el Markdown).
 */
export const LIMITES_TALLER = {
	nombre: 120,
	descripcion: 1_000,
	pasos: 60, // por taller
	tituloPaso: 120,
	contenido: 8_000 // por paso
} as const;

/** Un taller con precio 0 y publicado es público: sin login ni compra. Se confirma escribiendo esto. */
export const CONFIRMACION_GRATIS = 'GRATIS';

/** Imágenes pegadas como base64 (`data:image/…`): ocupan cientos de KB y revientan la fila. */
export const IMAGEN_EMBEBIDA = /\]\(\s*data:/i;

export function validarTaller(t: { nombre: string; descripcion: string }): string | null {
	if (t.nombre.length > LIMITES_TALLER.nombre)
		return `El nombre admite máximo ${LIMITES_TALLER.nombre} caracteres.`;
	if (t.descripcion.length > LIMITES_TALLER.descripcion)
		return `La descripción admite máximo ${LIMITES_TALLER.descripcion} caracteres (tiene ${t.descripcion.length}).`;
	return null;
}

export function validarPaso(p: { titulo: string; contenido: string }): string | null {
	if (!p.titulo) return 'El título del paso es obligatorio.';
	if (p.titulo.length > LIMITES_TALLER.tituloPaso)
		return `El título admite máximo ${LIMITES_TALLER.tituloPaso} caracteres.`;
	if (IMAGEN_EMBEBIDA.test(p.contenido))
		return 'Hay una imagen incrustada (data:…). Sube la imagen a otro sitio y usa su enlace.';
	if (p.contenido.length > LIMITES_TALLER.contenido)
		return `El contenido de un paso admite máximo ${LIMITES_TALLER.contenido} caracteres (tiene ${p.contenido.length}). Divídelo en dos pasos.`;
	return null;
}
