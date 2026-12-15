<script lang="ts">
  import { is, number, object, string } from "valibot";
  import { Button } from "#lib/components/ui/button/index.js";
  import { getNote } from "#lib/notes.remote.ts";
  import type { PageProps } from "./$types";

  let { params }: PageProps = $props();

  // What an error boundary receives when a remote function fails: the status
  // and message as plain data, not an `HttpError`, so `isHttpError` is false.
  const AppError = object({ message: string(), status: number() });
  const MISSING = new Set([400, 404]);
</script>

<svelte:head>
  <title>Note</title>
</svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-4 p-6">
  <a class="text-muted-foreground text-sm hover:underline" href="/notes">
    All notes
  </a>

  <svelte:boundary>
    {@const note = await getNote({ id: params.id })}
    <p class="text-lg">{note.body}</p>
    <time class="text-muted-foreground text-sm" datetime={note.createdAt}>
      {new Date(note.createdAt).toLocaleString()}
    </time>

    {#snippet pending()}
      <p class="text-muted-foreground">Loading…</p>
    {/snippet}

    {#snippet failed(cause, reset)}
      {#if is(AppError, cause) && MISSING.has(cause.status)}
        <p>This note doesn't exist.</p>
      {:else}
        <p>
          Couldn't load the note.
          <Button onclick={reset} size="xs" variant="outline">Retry</Button>
        </p>
      {/if}
    {/snippet}
  </svelte:boundary>
</main>
