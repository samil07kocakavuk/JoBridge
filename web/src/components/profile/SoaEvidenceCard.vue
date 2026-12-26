<script setup>
import { ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getGrpcAnalysis, getProfileCv, getSoapSummary, getSoapValidation } from '../../api';

const soaLoading = ref('');
const soaResult = ref(null);
const soaLabel = ref('');

async function resolveSyncedProfileId() {
  const res = await getProfileCv();
  if (!res?.cvId) {
    throw new Error('Senkronize profil kaydı bulunamadı');
  }
  return res.cvId;
}

async function runSoapSummary() {
  if (soaLoading.value) return;
  soaLoading.value = 'soap-summary';
  try {
    const id = await resolveSyncedProfileId();
    const data = await getSoapSummary(id);
    soaLabel.value = 'SOAP Özet Yanıtı (port 8081 · WSDL)';
    soaResult.value = data;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    soaLoading.value = '';
  }
}

async function runSoapValidation() {
  if (soaLoading.value) return;
  soaLoading.value = 'soap-validation';
  try {
    const id = await resolveSyncedProfileId();
    const data = await getSoapValidation(id);
    soaLabel.value = 'SOAP Doğrulama Yanıtı (port 8081 · WSDL)';
    soaResult.value = data;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    soaLoading.value = '';
  }
}

async function runGrpcAnalysis() {
  if (soaLoading.value) return;
  soaLoading.value = 'grpc-analysis';
  try {
    const id = await resolveSyncedProfileId();
    const data = await getGrpcAnalysis(id);
    soaLabel.value = 'gRPC Analiz Yanıtı (port 50051 · Protobuf)';
    soaResult.value = data;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    soaLoading.value = '';
  }
}
</script>

<template>
  <section class="soa-card">
    <div class="soa-card__box stack-sm">
      <div class="soa-card__bar">
        <div class="soa-card__info">
          <span class="field__label" style="margin: 0">Servis Protokol Kanıtı (SOA)</span>
          <span class="soa-card__hint">
            Profil özeti, doğrulama ve analiz servislerini canlı SOAP (WSDL) ve gRPC üzerinden test et.
          </span>
        </div>
        <div class="soa-card__actions">
          <button
            type="button"
            class="btn btn--sm btn--ghost"
            :disabled="Boolean(soaLoading)"
            @click="runSoapSummary"
          >
            {{ soaLoading === 'soap-summary' ? 'SOAP çalışıyor…' : 'SOAP Özet' }}
          </button>
          <button
            type="button"
            class="btn btn--sm btn--ghost"
            :disabled="Boolean(soaLoading)"
            @click="runSoapValidation"
          >
            {{ soaLoading === 'soap-validation' ? 'SOAP çalışıyor…' : 'SOAP Doğrulama' }}
          </button>
          <button
            type="button"
            class="btn btn--sm btn--ghost"
            :disabled="Boolean(soaLoading)"
            @click="runGrpcAnalysis"
          >
            {{ soaLoading === 'grpc-analysis' ? 'gRPC çalışıyor…' : 'gRPC Analiz' }}
          </button>
          <a
            href="/api/soap/wsdl"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn--sm btn--ghost"
          >
            WSDL (XML)
          </a>
        </div>
      </div>
      <div v-if="soaResult" class="soa-output">
        <div class="soa-output__head">
          <span class="mono small muted">{{ soaLabel }}</span>
          <button
            type="button"
            class="text-link small"
            style="background: transparent; border: 0; padding: 0"
            @click="soaResult = null"
          >
            Temizle
          </button>
        </div>
        <pre class="code soa-output__pre">{{ JSON.stringify(soaResult, null, 2) }}</pre>
      </div>
    </div>
  </section>
</template>

<style scoped>
.soa-card {
  position: relative;
  padding: 10px 20px;
}

.soa-card__box {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-surface);
  box-shadow: var(--shadow-xs);
  padding: 14px 16px;
}

.soa-card__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  width: 100%;
  min-width: 0;
}

.soa-card__info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 220px;
}

.soa-card__hint {
  font-size: 0.8rem;
  color: var(--muted);
}

.soa-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.soa-output {
  margin-top: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.soa-output__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.soa-output__pre {
  margin: 0;
  max-height: 240px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--radius-control-sm);
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 0.76rem;
  line-height: 1.45;
}
</style>
