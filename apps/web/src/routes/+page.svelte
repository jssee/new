<script lang="ts">
  import { Button } from "#lib/components/ui/button/index.js";
  import { health } from "#lib/health.remote.ts";
</script>

<svelte:head>
  <title>myapp</title>
</svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-4 p-6">
  <h1 class="text-2xl font-semibold">myapp</h1>

  <svelte:boundary>
    <p class="text-muted-foreground">API: {await health()}</p>

    {#snippet pending()}
      <p class="text-muted-foreground">API: checking…</p>
    {/snippet}

    {#snippet failed(_error, reset)}
      <p>
        API: unavailable
        <Button onclick={reset} size="xs" variant="outline">Retry</Button>
      </p>
    {/snippet}
  </svelte:boundary>

  <!-- rename:start -->
  <a class="hover:underline" href="/notes">Notes</a>
  <!-- rename:end -->
</main>
