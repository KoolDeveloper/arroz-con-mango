<script lang="ts">
	import { resolve } from '$app/paths';
	import SesionBar from '$lib/components/talleres/SesionBar.svelte';
	import PageShell from '$lib/components/ui/PageShell.svelte';
	import SectionHeader from '$lib/components/ui/SectionHeader.svelte';

	let { data } = $props();

	const ruta = $derived(`/aplicacion/talleres/${data.taller.id}/${data.n}`);
	const enlace = (n: number) =>
		resolve('/aplicacion/talleres/[id]/[paso]', { id: data.taller.id, paso: String(n) });
	const total = $derived(data.pasos.length);
</script>

<svelte:head><title>{data.titulo} · {data.taller.nombre} · Alejo Mentor</title></svelte:head>

<PageShell>
	{#snippet acciones()}
		<SesionBar usuario={data.usuario} redirectTo={ruta} />
	{/snippet}

	<a
		href={resolve('/aplicacion/talleres/[id]', { id: data.taller.id })}
		class="text-sm text-white/60 hover:text-accent"
	>
		← {data.taller.nombre}: índice
	</a>

	<div class="mt-6">
		<SectionHeader kicker="Paso {data.n} de {total}" titulo={data.titulo} alinear="left" />
	</div>

	{#if data.html}
		<article class="prose prose-lg mt-8 max-w-none prose-invert select-text prose-a:text-accent">
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- HTML generado por renderMarkdown (HTML crudo escapado, URLs filtradas) -->
			{@html data.html}
		</article>
	{:else}
		<p class="mt-8 text-white/60">Este paso aún no tiene contenido.</p>
	{/if}

	<nav class="mt-12 flex items-center justify-between gap-4 border-t border-white/10 pt-6">
		{#if data.n > 1}
			<a href={enlace(data.n - 1)} class="link-action">← {data.pasos[data.n - 2].titulo}</a>
		{:else}
			<span></span>
		{/if}
		{#if data.n < total}
			<a href={enlace(data.n + 1)} class="btn-primary">{data.pasos[data.n].titulo} →</a>
		{:else}
			<a href={resolve('/aplicacion/talleres/[id]', { id: data.taller.id })} class="btn-primary"
				>Volver al índice</a
			>
		{/if}
	</nav>
</PageShell>
