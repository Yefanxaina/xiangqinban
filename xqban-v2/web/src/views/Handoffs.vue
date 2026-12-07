<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client';
import { useAuth } from '../stores/auth';

interface Handoff {
  id: string; orderNo: string; itemName: string; fromOrg: string; toOrg: string;
  status: 'pending' | 'accepted' | 'returned'; note: string; createdAt: number;
  decidedAt?: number; decidedBy?: string; reason?: string;
}

const auth = useAuth();
const router = useRouter();
const incoming = computed(() => auth.user?.role === 'town');
const statusText = { pending: '待签收', accepted: '已签收', returned: '已退回' };
const items = ref<Handoff[]>([]);
const reasons = ref<Record<string, string>>({});
const pending = ref('');
const loading = ref(true);
const error = ref('');

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const direction = incoming.value ? 'incoming' : 'outgoing';
    items.value = (await api.get<{items: Handoff[]}>(`/handoffs?direction=${direction}`)).items;
  } catch (e) {
    items.value = [];
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}

async function decide(row: Handoff, action: 'accept' | 'return') {
  if (pending.value) return;
  const reason = (reasons.value[row.id] || '').trim();
  if (action === 'return' && !reason) {
    error.value = '请填写退回原因';
    return;
  }
  pending.value = row.id;
  error.value = '';
  try {
    const base = `/orders/${encodeURIComponent(row.orderNo)}/handoffs/${encodeURIComponent(row.id)}`;
    await api.post(`${base}/${action}`, action === 'return' ? { reason } : {});
    if (action === 'accept') await router.push(`/orders/${encodeURIComponent(row.orderNo)}`);
    else await load();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    pending.value = '';
  }
}

onMounted(load);
</script>

<template>
  <section class="queue">
    <h2>{{ incoming ? '本机构转交待办' : '我方发出的转交' }}</h2>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="loading">正在读取转交记录…</p>
    <p v-else-if="!items.length && !error">暂无转交记录</p>
    <article v-for="row in items" :key="row.id">
      <h3>{{ row.itemName }} · {{ statusText[row.status] }}</h3>
      <p>工单 {{ row.orderNo }} · {{ row.fromOrg }} → {{ row.toOrg }}</p>
      <p>{{ row.note }}</p>
      <p v-if="row.decidedAt">{{ new Date(row.decidedAt).toLocaleString() }} · {{ row.reason || '接收方已签收' }}</p>
      <div v-if="incoming && row.status === 'pending'" class="actions">
        <button type="button" :disabled="!!pending" @click="decide(row, 'accept')">签收工单</button>
        <label>退回原因 <input v-model="reasons[row.id]" maxlength="300"></label>
        <button type="button" :disabled="!!pending" @click="decide(row, 'return')">退回</button>
      </div>
      <RouterLink v-else-if="!incoming || row.status === 'accepted'" :to="`/orders/${encodeURIComponent(row.orderNo)}`">查看工单</RouterLink>
    </article>
  </section>
</template>

<style scoped>
.queue { max-width: 820px; }
article { border: 1px solid #e1e9e2; border-radius: 12px; background: #fff; padding: 12px 16px; margin-block: 12px; }
h3, p { margin: 6px 0; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 10px; }
button, input { min-height: 36px; padding-inline: 10px; }
</style>
