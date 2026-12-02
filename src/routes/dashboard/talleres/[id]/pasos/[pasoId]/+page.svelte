<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { LIMITES_TALLER } from '$lib/talleres';
	import MarkdownEditor from '$lib/components/dashboard/MarkdownEditor.svelte';

	let { data, form } = $props();

	// Estado editable inicializado una vez desde el servidor (no se re-sincroniza al guardar)
	// svelte-ignore state_referenced_locally
	let contenido = $state(data.paso?.contenido ?? '');
	let sinGuardar = $state(false);
	let guardando = $state(false);
	const excedido = $derived(contenido.length > LIMITES_TALLER.contenido);

	const guardadoOk = $derived(form?.guardado || page.url.searchParams.has('guardado'));
</script>

<svelte:head
	><title>{data.paso ? 'Editar paso' : 'Nuevo paso'} · {data.taller.nombre}</title></svelte:head
>

<svelte:window
	onbeforeunload={(e) => {
		if (sinGuardar) e.preventDefault();
	}}
/>

<div class="mb-6">
	<a
		href={resolve('/dashboard/talleres/[id]', { id: data.taller.id })}
		class="text-sm text-white/60 hover:text-accent">← {data.taller.nombre}</a
	>
	<h1 class="text-4xl text-accent md:text-5xl">{data.paso ? 'Editar paso' : 'Nuevo paso'}</h1>
</div>

{#if form?.error}
	<div class="alert alert-error mb-6">{form.error}</div>
{:else if guardadoOk && !sinGuardar}
	<div class="alert alert-ok mb-6">Paso guardado.</div>
{/if}

<form
	method="POST"
	action="?/guardar"
	class="space-y-6"
	oninput={() => (sinGuardar = true)}
	use:enhance={() => {
		guardando = true;
		return async ({ update, result }) => {
			if (result.type === 'success' || result.type === 'redirect') sinGuardar = false;
			await update({ reset: false });
			guardando = false;
		};
	}}
>
	<div class="panel">
		<label for="titulo" class="field-label">Título del paso</label>
		<input
			id="titulo"
			name="titulo"
			required
			maxlength={LIMITES_TALLER.tituloPaso}
			value={data.paso?.titulo ?? ''}
			class="field"
		/>
	</div>

	<div>
		<p class="mb-2 text-sm font-medium text-white/80">
			Contenido <span class="font-normal text-white/40"
				>(privado: solo lo ven quienes compraron el taller)</span
			>
		</p>
		<MarkdownEditor
			name="contenido"
			max={LIMITES_TALLER.contenido}
			bind:value={contenido}
			oninput={() => (sinGuardar = true)}
		/>
	</div>

	<div class="flex items-center gap-3">
		<button type="submit" disabled={guardando || excedido} class="btn-primary">
			{guardando ? 'Guardando…' : data.paso ? 'Guardar paso' : 'Crear paso'}
		</button>
		{#if sinGuardar}<span class="text-sm text-accent">Hay cambios sin guardar</span>{/if}
	</div>
</form>
