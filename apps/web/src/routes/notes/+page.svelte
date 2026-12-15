<script lang="ts">
  import { Button } from "#lib/components/ui/button/index.js";
  import { Input } from "#lib/components/ui/input/index.js";
  import { Label } from "#lib/components/ui/label/index.js";
  import { createNote, listNotes } from "#lib/notes.remote.ts";

  const { body } = createNote.fields;
</script>

<svelte:head>
  <title>Notes</title>
</svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-8 p-6">
  <h1 class="text-2xl font-semibold">Notes</h1>

  <form {...createNote} class="flex flex-col gap-2">
    <Label for="body">New note</Label>
    <div class="flex gap-2">
      <Input {...body.as("text")} id="body" />
      <Button disabled={createNote.pending > 0} type="submit">Add</Button>
    </div>
    {#each body.issues() ?? [] as issue (issue.message)}
      <p class="text-destructive text-sm">{issue.message}</p>
    {/each}
  </form>

  <svelte:boundary>
    {@const notes = await listNotes()}
    {#if notes.length === 0}
      <p class="text-muted-foreground">No notes yet.</p>
    {:else}
      <ul class="divide-border flex flex-col divide-y">
        {#each notes as note (note.id)}
          <li class="py-2">
            <a class="hover:underline" href="/notes/{note.id}">{note.body}</a>
          </li>
        {/each}
      </ul>
    {/if}

    {#snippet pending()}
      <p class="text-muted-foreground">Loading…</p>
    {/snippet}

    {#snippet failed(_error, reset)}
      <p>
        Couldn't load the notes.
        <Button onclick={reset} size="xs" variant="outline">Retry</Button>
      </p>
    {/snippet}
  </svelte:boundary>
</main>
