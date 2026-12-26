<script setup>
defineProps({
  size: { type: [Number, String], default: 24 }
});
</script>

<template>
  <svg
    :width="size"
    :height="Math.round((Number(size) * 40) / 48)"
    viewBox="0 0 48 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style="display: block; flex-shrink: 0"
    aria-hidden="true"
  >
    <!-- Modern Google Meet Camera Mark -->
    <path
      d="M27.5 20L32.8 25.9L39 30.2V9.8L32.8 14.1L27.5 20Z"
      fill="#00832D"
    />
    <path
      d="M0 28.5V35C0 37.761 2.239 40 5 40H11.5L13 33.5L11.5 28.5H0Z"
      fill="#0066DA"
    />
    <path
      d="M11.5 0L0 11.5L6.5 13L11.5 11.5L13 6.5L11.5 0Z"
      fill="#EA4335"
    />
    <rect x="0" y="11.5" width="11.5" height="17" fill="#2684FC" />
    <path
      d="M44.3 4.8L39 9.8V30.2L44.3 35.2C45.9 36.6 48 35.45 48 33.3V6.7C48 4.55 45.9 3.4 44.3 4.8Z"
      fill="#00AC47"
    />
    <path
      d="M27.5 20V28.5H11.5V40H34C36.761 40 39 37.761 39 35V30.2L27.5 20Z"
      fill="#00AC47"
    />
    <path
      d="M34 0H11.5V11.5H27.5V20L39 9.8V5C39 2.239 36.761 0 34 0Z"
      fill="#FFBA00"
    />
  </svg>
</template>
