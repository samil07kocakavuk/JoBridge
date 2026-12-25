<script setup>
defineProps({ profile: { type: Object, required: true } });
const labels = {
  academicTitle: 'Unvan', institution: 'Kurum', department: 'Bölüm', biography: 'Biyografi',
  degreeLevel: 'Derece', field: 'Alan', researchInterests: 'Araştırma ilgileri', methods: 'Yöntemler',
  publications: 'Araştırma çıktıları', languages: 'Diller', orcid: 'ORCID', scholarUrl: 'Akademik profil'
};
</script>
<template>
  <div class="stack-sm" style="overflow-wrap: anywhere">
    <strong v-if="profile.name">{{ profile.name }}</strong>
    <p v-if="profile.match">Uygunluk: %{{ profile.match.score }}</p>
    <p v-if="profile.skills?.length"><strong>İlgili beceriler:</strong> {{ profile.skills.join(', ') }}</p>
    <section v-if="profile.experiences?.length">
      <strong>İlgili mesleki deneyim</strong>
      <div v-for="(job, i) in profile.experiences" :key="i">
        <p>{{ job.role }} · {{ job.company }} · {{ job.startDate }} — {{ job.endDate || 'Devam ediyor' }}</p>
        <p>{{ job.description }}</p>
      </div>
    </section>
    <template v-for="(label, key) in labels" :key="key">
      <p v-if="profile[key]"><strong>{{ label }}:</strong> {{ profile[key] }}</p>
    </template>
    <strong v-if="profile.works?.length">Akademik Yayınlar</strong>
    <p v-for="work in profile.works" :key="work.id">{{ work.title }} · {{ work.venue }} {{ work.year }} · {{ work.citations }} atıf · {{ work.doi }}</p>
  </div>
</template>
