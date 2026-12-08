<script>
  // Icons from design/figma/foundations.js: 24 grid, 1.75 stroke, round caps, in the text color.
  let { name, size = 24 } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.75"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'auto theme'}
    <circle cx="12" cy="12" r="8" />
    <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" />
  {:else if name === 'settings'}
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  {:else if name === 'search'}
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.3 15.3L20 20" />
  {:else if name === 'video'}
    <rect x="3" y="6.5" width="12.5" height="11" rx="2.5" />
    <path d="M15.5 10.5l5-3v9l-5-3z" />
  {:else if name === 'wifi'}
    <path d="M2.5 9.2a14 14 0 0 1 19 0" />
    <path d="M5.6 12.7a9.5 9.5 0 0 1 12.8 0" />
    <path d="M8.8 16.1a5 5 0 0 1 6.4 0" />
    <circle cx="12" cy="19.4" r="1.1" fill="currentColor" />
  {:else if name === 'sd card'}
    <path d="M6 21.5a2 2 0 0 1-2-2V7l4.5-4.5H18a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2Z" />
    <path d="M10 6.5v3.5M13 6.5v3.5M16 6.5v3.5" />
  {:else if name === 'download'}
    <path d="M12 4v11M7 10.5l5 5 5-5" />
    <path d="M4.5 16.5v1.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1.5" />
  {:else if name === 'back'}
    <path d="M15 5l-7 7 7 7" />
  {:else if name === 'forward'}
    <path d="M9 5l7 7-7 7" />
  {:else if name === 'close'}
    <path d="M6 6l12 12M18 6L6 18" />
  {:else if name === 'time'}
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  {:else if name === 'repeat'}
    <path d="M4.5 11.5V10a3 3 0 0 1 3-3h12M16.5 4l3 3-3 3M19.5 12.5V14a3 3 0 0 1-3 3h-12M7.5 20l-3-3 3-3" />
  {:else if name === 'place'}
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.3" />
  {:else if name === 'notes'}
    <path d="M5 6.5h14M5 11h14M5 15.5h14M5 20h8" />
  {:else if name === 'today'}
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <circle cx="12" cy="15.2" r="1.8" fill="currentColor" />
  {:else if name === 'edit'}
    <path d="M15.5 5.5l3 3L8.5 18.5 4.5 19.5l1-4z" />
    <path d="M13.5 7.5l3 3" />
  {:else if name === 'remove'}
    <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
  {:else if name === 'private'}
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  {:else if name === 'add person'}
    <circle cx="10" cy="8.5" r="3.5" />
    <path d="M3.5 20a6.5 6.5 0 0 1 11-4.7M18.5 14v6M15.5 17h6" />
  {:else if name === 'light'}
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  {:else if name === 'dark'}
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  {:else if name === 'sync'}
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" />
  {:else if name === 'list'}
    <path d="M9 7h11M9 12h11M9 17h11" />
    <circle cx="4.8" cy="7" r="1" fill="currentColor" />
    <circle cx="4.8" cy="12" r="1" fill="currentColor" />
    <circle cx="4.8" cy="17" r="1" fill="currentColor" />
  {:else if name === 'add'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'done'}
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  {:else if name === 'share link'}
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  {:else if name === 'problem'}
    <path d="M12 4l9 16H3z" />
    <path d="M12 10v4M12 17.2v.1" />
  {/if}
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
