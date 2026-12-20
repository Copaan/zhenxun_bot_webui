<template>
  <svg aria-hidden="true" :width="size" :height="size" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="none" class="palette-icon">
    <path v-if="paths[0]" :d="paths[0]" fill="var(--wash, var(--rose))" />
    <path v-if="paths[1]" :d="paths[1]" />
  </svg>
</template>
<script>
const icons = {
  "tv": ["M2 8Q2 6 5 6H19Q22 6 22 9V18Q22 20 19 20H5Q2 20 2 17Z", "M9 6 6 2m9 4 3-4M7 11v3m10-3v3m-7 1q2 2 4 0M7 20v2m10-2v2"],
  "home": ["M3 10 12 3l9 7v9q0 2-2 2H5q-2 0-2-2Z", "M9 21v-7h6v7M2 11l10-8 10 8"],
  "bot": ["M2 10Q2 7 5 7h14q3 0 3 3v7q0 3-3 3H5q-3 0-3-3Z", "M8 12v3m8-3v3M12 7V4M10 3h4"],
  "box": ["M4 7l8-4 8 4v10l-8 4-8-4Z", "M4 7l8 4 8-4M12 11v10M8 5l8 4v4"],
  "ai": ["M10 3Q11.5 11 19 13Q11.5 14 10 22Q8 14 1 13Q8 11 10 3Z", "M19 2v6m-3-3h6"],
  "sys": ["M9 2h6l.7 3 2.7 1.5 3-.5 1.2 5-2.6 2-.4 2.5 1.5 2.6-4 3.2-2.6-1.9H10l-2.8 1.8-4-3 1.6-3-.8-3-2.2-1.7 1.5-4.7 3 .6L9 5Z", "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0"],
  "msg": ["M2 7q0-3 4-3h12q4 0 4 3v8q0 3-4 3H9l-5 3v-3q-2 0-2-3Z", "M7 10h10M7 14h6"],
  "plug": ["M5 9h14v3a7 7 0 0 1-14 0Z", "M9 9V3m6 6V3m-3 16v3"],
  "log": ["M5 3h14v18H5Z", "M9 8h6m-6 4h6m-6 4h3M3 7h3m-3 5h3m-3 5h3"],
  "chart": ["M3 20V13h4v7zm7 0V5h4v15zm7 0V9h4v11Z", ""],
  "close": ["", "M5 5l14 14M5 19L19 5"],
  "check": ["", "M4 12l5 5 11-11"],
  "search": ["", "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6"],
  "refresh": ["", "M20 10a8 8 0 1 0-1 7M20 4v6h-6"],
  "copy": ["", "M9 9h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2ZM5 15H4q-2 0-2-2V4q0-2 2-2h9q2 0 2 2v1"],
  "rename": ["", "M14 3h5m-2.5 0v18M14 21h5M13 6H4q-2 0-2 2v8q0 2 2 2h9M20 6q2 0 2 2v8q0 2-2 2M6 15l2.5-6 2.5 6M7 13h3"],
  "clock": ["M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0", "M12 6v6l4 2"],
  "warn": ["M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0", "M12 6v7M12 17v.5"],
  "arrow": ["", "M5 12h14m-6-6 6 6-6 6"],
  "people": ["M3 20q0-6 7-6t7 6ZM14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0", "M17 5q6 4 0 7m1 3q4 1 4 5"],
  "store": ["M4 8h16l1 13H3Z", "M8 10V6a4 4 0 0 1 8 0v4M9 14q3 4 6 0"],
  "data": ["M3 6a9 3 0 0 0 18 0v12a9 3 0 0 1-18 0ZM3 6a9 3 0 0 1 18 0", "M3 12a9 3 0 0 0 18 0"],
  "terminal": ["M2 5h20v14H2Z", "m6 9 3 3-3 3m6 0h4"],
  "heart": ["M12 21C-9 8 6 0 12 7c6-7 21 1 0 14Z", "M6 10l1-1"],
  "book": ["M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1Z", "M12 6v14M5 9h3"],
  "image": ["M3 3h18v18H3Z", "M3 17l6-6 4 4 3-3 5 5M16 8h1"],
}
export default {
  name: 'PaletteIcon',
  props: { name: { type: String, required: true }, size: { type: Number, default: 22 } },
  computed: { paths() { return Object.prototype.hasOwnProperty.call(icons, this.name) ? icons[this.name] : icons.ai } },
}
</script>
