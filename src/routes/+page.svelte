<script lang="ts">
	import { tick } from 'svelte';
	import { appState } from '$lib/stores/appState.svelte';
	import { setupLandingAnimations } from '$lib/landing/animations';
	import { SectionNavigator } from '$lib/landing/sectionNavigator.svelte';
	import TransitionCurtain from '$lib/components/ui/TransitionCurtain.svelte';
	import ScrollHint from '$lib/components/ui/ScrollHint.svelte';
	import HeroSection from '$lib/components/landing/HeroSection.svelte';
	import ProfileSection from '$lib/components/landing/ProfileSection.svelte';
	import SocialSection from '$lib/components/landing/SocialSection.svelte';
	import CardsSection from '$lib/components/landing/CardsSection.svelte';
	import TalleresSection from '$lib/components/landing/TalleresSection.svelte';
	import AgendaSection from '$lib/components/agenda/AgendaSection.svelte';
	import MentoriaWarning from '$lib/components/agenda/MentoriaWarning.svelte';

	let { data, form } = $props();

	// Orden de las secciones dentro de <main>
	const SECCION = { hero: 0, talleres: 1, perfil: 2, redes: 3, tarjetas: 4, agenda: 5 } as const;

	let mainEl: HTMLElement;
	let curtain: TransitionCurtain;
	const nav = new SectionNavigator((dir, onMidpoint) => curtain.play(dir, onMidpoint));

	let avisoAbierto = $state(false);
	let fondoPausado = $state(false);
	let overflowAntes = '';

	function abrirAviso() {
		if (avisoAbierto) return;
		avisoAbierto = true;
		fondoPausado = true;

		if (mainEl) {
			overflowAntes = mainEl.style.overflow;
			mainEl.style.overflow = 'hidden';
		}
	}

	async function continuarAviso() {
		avisoAbierto = false;
		fondoPausado = false;
		if (mainEl) mainEl.style.overflow = overflowAntes;

		// Sin scroll: el usuario sigue en su posicion y ve el contenido de la pagina
		await tick();
		mainEl?.focus({ preventScroll: true });
	}

	// Una sola vez al cargar, cuando ya desaparecio el loader
	$effect(() => {
		if (appState.isInitialLoading) return;

		const timer = setTimeout(() => abrirAviso(), 700);
		return () => clearTimeout(timer);
	});

	$effect(() => nav.observe(mainEl));
	$effect(() => {
		if (!appState.isInitialLoading) return setupLandingAnimations(mainEl);
	});
</script>

<main
	bind:this={mainEl}
	inert={avisoAbierto}
	class="h-dvh snap-y snap-mandatory overflow-x-hidden overflow-y-auto overscroll-y-none outline-none"
	tabindex="-1"
>
	<TransitionCurtain bind:this={curtain} />
	{#if nav.current < SECCION.agenda}<ScrollHint />{/if}

	<HeroSection
		active={nav.current === SECCION.hero}
		ready={!appState.isInitialLoading}
		{fondoPausado}
		onReservar={() => nav.goTo(SECCION.agenda)}
		onHistoria={() => nav.goTo(SECCION.perfil)}
	/>
	<TalleresSection active={nav.current === SECCION.talleres} talleres={data.talleres} />
	<ProfileSection active={nav.current === SECCION.perfil} />
	<SocialSection active={nav.current === SECCION.redes} />
	<CardsSection active={nav.current === SECCION.tarjetas} />
	<AgendaSection
		tiposCita={data.tiposCita}
		franjas={data.franjas}
		paypalHabilitado={data.paypalHabilitado}
		error={form?.error}
	/>
</main>

{#if avisoAbierto}
	<!-- Aviso único al cargar la pagina, una vez por carga -->
	<MentoriaWarning oncontinuar={continuarAviso} onfondoReanudar={() => (fondoPausado = false)} />
{/if}
