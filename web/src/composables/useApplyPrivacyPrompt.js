import { ref } from 'vue';
import { getProfile } from '../api';

const isOpen = ref(false);
const hiddenFields = ref([]);
const companyName = ref('');
const jobTitle = ref('');

let pendingResolver = null;

function resolvePrompt(result) {
  isOpen.value = false;
  const resolve = pendingResolver;
  pendingResolver = null;
  if (resolve) resolve(Boolean(result));
}

export function extractHiddenContactFields(profile) {
  if (!profile) return [];
  const privacy = profile.privacy || {};
  const list = [];

  if (privacy.email === 'only_me' && String(profile.email || '').trim()) {
    list.push('email');
  }
  if (privacy.phone === 'only_me' && String(profile.phone || '').trim()) {
    list.push('phone');
  }
  if (
    privacy.address === 'only_me' &&
    [profile.district, profile.city, profile.country].some((part) => String(part || '').trim())
  ) {
    list.push('address');
  }

  return list;
}

export async function confirmApplyPrivacyDisclosure(job) {
  if (pendingResolver) {
    resolvePrompt(false);
  }

  let profile = null;
  try {
    profile = await getProfile();
  } catch {
    return true;
  }

  const fields = extractHiddenContactFields(profile);
  if (!fields.length) {
    return true;
  }

  hiddenFields.value = fields;
  companyName.value = String(job?.company || '').trim();
  jobTitle.value = String(job?.title || '').trim();
  isOpen.value = true;

  return new Promise((resolve) => {
    pendingResolver = resolve;
  });
}

export function acceptApplyPrivacyDisclosure() {
  resolvePrompt(true);
}

export function dismissApplyPrivacyDisclosure() {
  resolvePrompt(false);
}

export function useApplyPrivacyPrompt() {
  return {
    isOpen,
    hiddenFields,
    companyName,
    jobTitle,
    acceptApplyPrivacyDisclosure,
    dismissApplyPrivacyDisclosure
  };
}
