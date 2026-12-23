<script setup lang="ts">
defineProps<{
  title?: string
  footer?: string
}>()
</script>

<template>
  <section class="ios-group">
    <h2 v-if="title" class="ios-group-title">{{ title }}</h2>
    <div class="ios-card">
      <slot />
    </div>
    <p v-if="footer" class="ios-group-footer">{{ footer }}</p>
  </section>
</template>