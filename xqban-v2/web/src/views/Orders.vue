<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from '../api/client';
import { stateText, stateTone, resultText, lineText, sourceText } from '../utils/status';

interface Order {
  no: string; elderId: string; itemName: string; line: string; source: string;
  platformState: string; businessConclusion: string; resultSource: 'mock' | 'manual' | 'official';
  evidenceVerified: boolean; demo: boolean; assignee?: string;
}

const items = ref<Order[]>([]);
const state = ref('');
const loading = ref(false);
const err = ref('');

async function load() {
  loading.value = true; err.value = '';
  try {
    const q = state.value ? `?state=${state.value}` : '';
    items.value = (await api.get<{ items: Order[] }>(`/orders${q}`)).items;
  } catch (e) { err.value = (e as Error).message; } finally { loading.value = false; }
}
onMounted(load);
</script>

<template>
  <div>
    <h2>工单中心</h2>
    <div class="bar">
      <select v-model="state" @change="load">
        <option value="">全部状态</option>
        <option value="pending_accept">待受理</option>
        <option value="processing">办理中</option>
        <option value="need_materials">待补材料</option>
        <option value="awaiting_external">待外部确认</option>
        <option value="done">已办结</option>
        <option value="terminated">已终止</option>
      </select>
      <span class="count">{{ items.length }} 条</span>
    </div>
    <p v-if="err" class="err">{{ err }}</p>

    <table class="tbl">
      <thead>
        <tr><th>工单号</th><th>事项</th><th>条线</th><th>来源</th><th>状态</th><th>业务结果</th><th>来源标识</th><th></th></tr>
      </thead>
      <tbody>
        <tr v-for="o in items" :key="o.no">
          <td class="mono">{{ o.no }}</td>
          <td>{{ o.itemName }}</td>
          <td>{{ lineText[o.line] || o.line }}</td>
          <td>{{ sourceText[o.source] || o.source }}</td>
          <td><span :class="['pill', stateTone(o.platformState)]">{{ stateText(o.platformState) }}</span></td>
          <td>{{ resultText(o) }}</td>
          <td>
            <span v-if="o.resultSource === 'mock'" class="tag mock">模拟</span>
            <span v-else-if="o.resultSource === 'manual'" class="tag manual">人工登记</span>
            <span v-else class="tag official">官方</span>
          </td>
          <td><router-link :to="`/orders/${o.no}`">详情</router-link></td>
        </tr>
        <tr v-if="!items.length"><td colspan="8" class="empty">{{ loading ? '加载中…' : '暂无工单' }}</td></tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
h2 { font-size: 18px; margin: 0 0 12px; }
.bar { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
select { height: 34px; border-radius: 8px; border: 1px solid #e7e2d8; padding: 0 10px; }
.count { color: #8a968e; font-size: 13px; }
.err { color: #be4a3f; font-size: 13px; }
.tbl { width: 100%; border-collapse: collapse; background: #fff; border-radius: 14px; overflow: hidden; }
th, td { text-align: left; padding: 11px 12px; border-bottom: 1px solid #f2efe8; font-size: 13px; }
th { color: #8a968e; font-weight: 500; background: #faf9f6; }
.mono { font-family: ui-monospace, Consolas, monospace; color: #8a968e; font-size: 12px; }
.pill { border-radius: 999px; padding: 2px 10px; font-size: 12px; }
.pill.muted { background: #f0efe9; color: #6b6f68; }
.pill.info { background: #e8eff6; color: #2f6fa8; }
.pill.warn { background: #faede2; color: #c2703d; }
.pill.ok { background: #e8f1ec; color: #17724f; }
.pill.danger { background: #f8e9e7; color: #be4a3f; }
.tag { font-size: 11px; border-radius: 6px; padding: 2px 7px; }
.tag.mock { background: #fff7ea; color: #a9620d; border: 1px dashed #f1c68a; }
.tag.manual { background: #eef2ef; color: #3c4b43; }
.tag.official { background: #e8f1ec; color: #0a7539; }
.empty { text-align: center; color: #b7bfb7; }
</style>
