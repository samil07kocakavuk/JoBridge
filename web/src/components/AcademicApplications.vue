<script setup>
import { onMounted, ref } from 'vue';
import { apiFetch } from '../api/client';
import AcademicSnapshot from './AcademicSnapshot.vue';
const rows = ref([]);
const error = ref('');
onMounted(async () => {
  try {
    rows.value = await apiFetch('/research/employer/applications');
  } catch (e) {
    error.value = e.message;
  }
});
</script>
<template>
  <section class="panel">
    <div class="panel__body stack-sm">
      <h2 class="panel__title">Akademik başvurular ({{ rows.length }})</h2>
      <p v-if="error" role="alert">{{ error }}</p>
      <details v-for="row in rows" :key="row.id">
        <summary>{{ row.name }} · {{ row.title }}</summary>
        <router-link class="text-link" :to="`/research/${row.opportunityId}`">İlanı gör</router-link>
        <p>{{ row.note }}</p>
        <AcademicSnapshot v-if="row.profile" :profile="row.profile" />
        <p v-else>Bu başvuruya akademik geçmiş eklenmemiş.</p>
      </details>
    </div>
  </section>
</template>
