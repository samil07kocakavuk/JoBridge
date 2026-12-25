import { ElMessage } from 'element-plus';
import { apiFetch, getToken } from './client';

export function aiFillAcademicProfile(payload = {}) {
  return apiFetch('/research/academic/ai-fill', { method: 'POST', body: payload });
}

export async function academicPdfBlob(opportunityId) {
  const query = opportunityId ? `?opportunityId=${encodeURIComponent(opportunityId)}` : '';
  const response = await fetch(`/api/research/academic/pdf${query}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/pdf')) {
    throw new Error('Akademik CV alınamadı.');
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error('CV dosyası boş.');
  return blob;
}

export async function downloadAcademicCv(opportunityId) {
  try {
    const blob = await academicPdfBlob(opportunityId);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = opportunityId ? 'birlesik-cv.pdf' : 'akademik-cv.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) {
    ElMessage.error(error.message);
  }
}
