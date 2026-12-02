<script>
  // The Wi-Fi icon with as many arcs lit as the signal has bars (1 to 4). Unlit arcs are faint,
  // as in the Figma network list.
  let { bars = 4, size = 24 } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.75"
  stroke-linecap="round"
  aria-hidden="true"
>
  <path d="M2.5 9.2a14 14 0 0 1 19 0" opacity={bars >= 4 ? 1 : 0.3} />
  <path d="M5.6 12.7a9.5 9.5 0 0 1 12.8 0" opacity={bars >= 3 ? 1 : 0.3} />
  <path d="M8.8 16.1a5 5 0 0 1 6.4 0" opacity={bars >= 2 ? 1 : 0.3} />
  <circle cx="12" cy="19.4" r="1.1" fill="currentColor" stroke="none" />
</svg>
