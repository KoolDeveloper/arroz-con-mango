<script lang="ts">
	import { formatearFechaHora } from '$lib/formato';
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { CONFIRMACION_GRATIS, LIMITES_TALLER } from '$lib/talleres';

	let { data, form } = $props();

	let sinGuardar = $state(false);
	let guardando = $state(false);

	const guardadoOk = $derived(form?.guardado || page.url.searchParams.has('guardado'));
</script>

<svelte:window
	onbeforeunload={(e) => {
		if (sinGuardar) e.preventDefault();
	}}
/>

<div class="mb-6 flex items-center justify-between">
	<div>
		<a href={resolve('/dashboard/talleres')} class="text-sm text-white/60 hover:text-accent"
			>← Talleres</a
		>
		<h1 class="text-4xl text-accent md:text-5xl">
			{data.taller ? 'Editar taller' : 'Nuevo taller'}
		</h1>
	</div>
	{#if data.taller}
		<a
			href={resolve('/aplicacion/talleres/[id]', { id: data.taller.id })}
			target="_blank"
			class="link-action text-sm"
		>
			Ver página pública ↗
		</a>
	{/if}
</div>

{#if form?.error}
	<div class="alert alert-error mb-6">{form.error}</div>
{:else if guardadoOk && !sinGuardar}
	<div class="alert alert-ok mb-6">Cambios guardados.</div>
{/if}

<form
	method="POST"
	action="?/guardar"
	class="space-y-6"
	oninput={() => (sinGuardar = true)}
	use:enhance={({ formData, cancel }) => {
		// Gratis + publicado = público sin login: se confirma al publicarlo así (no en cada guardado)
		const gratisPublico =
			Number(formData.get('precio')) === 0 && formData.get('publicado') === 'on';
		const yaEraPublicoGratis = data.taller?.precio === 0 && data.taller.publicado;
		if (gratisPublico && !yaEraPublicoGratis) {
			const respuesta = prompt(
				`Este taller será GRATIS y PÚBLICO: cualquiera podrá ver todo su contenido, sin iniciar sesión ni comprar.\n\nPara confirmar escribe ${CONFIRMACION_GRATIS}:`
			);
			if (respuesta?.trim() !== CONFIRMACION_GRATIS) {
				cancel();
				return;
			}
			formData.set('confirmarGratis', CONFIRMACION_GRATIS);
		}
		guardando = true;
		return async ({ update, result }) => {
			if (result.type === 'success' || result.type === 'redirect') sinGuardar = false;
			await update({ reset: false });
			guardando = false;
		};
	}}
>
	<div class="panel grid gap-4 md:grid-cols-3">
		<div class="md:col-span-2">
			<label for="nombre" class="field-label">Nombre</label>
			<input
				id="nombre"
				name="nombre"
				required
				maxlength={LIMITES_TALLER.nombre}
				value={data.taller?.nombre ?? ''}
				class="field"
			/>
		</div>
		<div>
			<label for="precio" class="field-label">
				Precio (COP) <span class="font-normal text-white/40">(0 = gratis y público)</span>
			</label>
			<input
				id="precio"
				name="precio"
				type="number"
				min="0"
				step="1"
				required
				value={data.taller?.precio ?? ''}
				class="field"
			/>
		</div>
		<div class="md:col-span-3">
			<label for="descripcion" class="field-label">
				Descripción <span class="font-normal text-white/40"
					>(pública: la ve quien aún no lo ha comprado)</span
				>
			</label>
			<textarea
				id="descripcion"
				name="descripcion"
				rows="3"
				maxlength={LIMITES_TALLER.descripcion}
				class="field">{data.taller?.descripcion ?? ''}</textarea
			>
		</div>
		<label class="flex items-center gap-2 text-sm text-white/80 md:col-span-3">
			<input type="checkbox" name="publicado" checked={data.taller?.publicado ?? false} />
			Publicado (visible en el catálogo y disponible para comprar)
		</label>
	</div>

	<div class="flex items-center gap-3">
		<button type="submit" disabled={guardando} class="btn-primary">
			{guardando ? 'Guardando…' : data.taller ? 'Guardar cambios' : 'Crear taller'}
		</button>
		{#if sinGuardar}<span class="text-sm text-accent">Hay cambios sin guardar</span>{/if}
	</div>
</form>

{#if data.taller}
	<section class="panel mt-10">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-2xl text-white">Pasos</h2>
			{#if data.pasos.length < LIMITES_TALLER.pasos}
				<a
					href={resolve('/dashboard/talleres/[id]/pasos/[pasoId]', {
						id: data.taller.id,
						pasoId: 'nuevo'
					})}
					class="btn-primary btn-sm">+ Nuevo paso</a
				>
			{/if}
		</div>
		<p class="mb-4 text-sm text-white/50">
			El contenido (privado: solo lo ven quienes compraron) se divide en pasos. Cada uno admite
			hasta {LIMITES_TALLER.contenido.toLocaleString('es-CO')} caracteres y quien compró los ve en un
			índice. Máximo {LIMITES_TALLER.pasos} pasos.
		</p>

		<ol class="divide-y divide-white/10">
			{#each data.pasos as paso, i (paso.id)}
				<li class="flex flex-wrap items-center gap-3 py-3">
					<span class="w-8 text-right text-white/40">{i + 1}.</span>
					<a
						href={resolve('/dashboard/talleres/[id]/pasos/[pasoId]', {
							id: data.taller.id,
							pasoId: paso.id
						})}
						class="min-w-48 flex-1 font-medium hover:text-primary hover:underline">{paso.titulo}</a
					>
					<span class="text-xs text-white/40">
						{paso.largo.toLocaleString('es-CO')} / {LIMITES_TALLER.contenido.toLocaleString(
							'es-CO'
						)}
					</span>
					<form method="POST" action="?/moverPaso" use:enhance class="flex gap-1">
						<input type="hidden" name="pasoId" value={paso.id} />
						<button
							name="dir"
							value="arriba"
							disabled={i === 0}
							class="btn-sm text-white/60 hover:text-white disabled:opacity-30"
							title="Subir">↑</button
						>
						<button
							name="dir"
							value="abajo"
							disabled={i === data.pasos.length - 1}
							class="btn-sm text-white/60 hover:text-white disabled:opacity-30"
							title="Bajar">↓</button
						>
					</form>
					<form
						method="POST"
						action="?/eliminarPaso"
						use:enhance={({ cancel }) => {
							if (!confirm(`¿Eliminar el paso "${paso.titulo}"?`)) cancel();
						}}
					>
						<input type="hidden" name="pasoId" value={paso.id} />
						<button class="link-danger">Eliminar</button>
					</form>
				</li>
			{:else}
				<li class="py-4 text-center text-white/50">
					Aún no hay pasos: quien compre el taller no verá contenido.
				</li>
			{/each}
		</ol>
	</section>

	<section class="panel mt-10">
		<h2 class="mb-4 text-2xl text-white">Accesos</h2>

		{#if form?.errorAcceso}
			<div class="alert alert-error mb-4">{form.errorAcceso}</div>
		{:else if form?.accesoOk}
			<div class="alert alert-ok mb-4">{form.accesoOk}</div>
		{/if}

		<form method="POST" action="?/darAcceso" use:enhance class="mb-6 flex flex-wrap gap-2">
			<input
				type="email"
				name="email"
				required
				placeholder="correo@ejemplo.com"
				class="field min-w-64 flex-1"
			/>
			<button class="btn-secondary btn-sm">Dar acceso manual</button>
		</form>

		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th class="p-3">Usuario</th>
						<th class="p-3">Estado</th>
						<th class="p-3">Creado</th>
						<th class="p-3">Aprobado</th>
						<th class="p-3"></th>
					</tr>
				</thead>
				<tbody>
					{#each data.accesos as a (a.usuarioId)}
						<tr>
							<td class="p-3">
								<p class="font-medium">{a.nombre}</p>
								<p class="text-xs text-white/50">{a.email}</p>
							</td>
							<td class="p-3">
								<span
									class="badge
									{a.estado === 'aprobado' ? 'badge-ok' : ''}
									{a.estado === 'pendiente' ? 'badge-warn' : ''}
									{a.estado === 'rechazado' ? 'badge-error' : ''}"
								>
									{a.estado}
								</span>
							</td>
							<td class="p-3 text-xs">{formatearFechaHora(a.creadoEn)}</td>
							<td class="p-3 text-xs">{formatearFechaHora(a.aprobadoEn)}</td>
							<td class="p-3">
								{#if a.estado === 'aprobado'}
									<form
										method="POST"
										action="?/quitarAcceso"
										use:enhance={({ cancel }) => {
											if (!confirm(`¿Quitar el acceso a ${a.email}?`)) cancel();
										}}
									>
										<input type="hidden" name="usuarioId" value={a.usuarioId} />
										<button class="link-danger">Quitar acceso</button>
									</form>
								{/if}
							</td>
						</tr>
					{:else}
						<tr
							><td colspan="5" class="p-4 text-center text-white/50"
								>Nadie ha comprado este taller aún.</td
							></tr
						>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}
