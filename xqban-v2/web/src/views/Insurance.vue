<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from '../api/client';
import { insText, INSURANCE_TYPE, VERIFY_METHOD } from '../utils/status';

const year = ref(2027);
const households = ref<any[]>([]);
const summary = ref<any>(null);
const msg = ref('');
const err = ref('');

async function load() {
  err.value = '';
  try { households.value = (await api.get<{ items: any[] }>(`/insurance/households?year=${year.value}`)).items; }
  catch (e) { err.value = (e as Error).message; }
}
async function openSummary(id: string) {
  summary.value = await api.get(`/insurance/households/${id}/summary`);
}

async function verify(id: string, code: string, type: string) {
  msg.value = ''; err.value = '';
  try {
    const r = await api.post<any>(`/insurance/records/${id}/verify`, {
      insureType: type, verifyMethod: 'door', conclusionCode: code,
    });
    msg.value = r.note || `已登记：${insText(code)}`;
    if (summary.value) await openSummary(summary.value.household.id);
    await load();
  } catch (e) { err.value = (e as Error).message; }
}

async function close(id: string) {
  msg.value = ''; err.value = '';
  try {
    await api.post(`/insurance/records/${id}/close`, { closeReasonCode: 'MANUAL_CLOSE', evidenceId: 'EV-DEMO', closedScope: 'this_round' });
    msg.value = '已销号（本轮）';
    if (summary.value) await openSummary(summary.value.household.id);
  } catch (e) { err.value = (e as Error).message; }
}
onMounted(load);
</script>

<template>
  <div class="page">
    <h2>医保参保核对台账 · {{ year }}</h2>
    <p class="hint">台账销号 ≠ 参保成功；已参加职工医保只标记“无需重复参保”。</p>
    <p v-if="err" class="err">{{ err }}</p>

    <table class="tbl">
      <thead><tr><th>户号</th><th>村组</th><th>人数</th><th>已核实</th><th>已参保</th><th>无需参保</th><th>待跟进</th><th></th></tr></thead>
      <tbody>
        <tr v-for="h in households" :key="h.id">
          <td>{{ h.household_no }}</td><td>{{ h.group_name }}</td><td>{{ h.member_total }}</td>
          <td>{{ h.verified_cnt }}</td><td>{{ h.paid_cnt }}</td><td>{{ h.no_need_cnt }}</td><td>{{ h.open_cnt }}</td>
          <td><button class="mini" @click="openSummary(h.id)">查看</button></td>
        </tr>
      </tbody>
    </table>

    <div v-if="summary" class="card">
      <h3>户 {{ summary.household.no }} · 共 {{ summary.household.memberTotal }} 人</h3>
      <p :class="['sum', summary.sumOk ? 'ok' : 'bad']">
        已核实 {{ summary.counts.verified }} + 待跟进 {{ summary.counts.open }} = {{ summary.household.memberTotal }}
        <span v-if="summary.sumOk">✓ 账实相符</span>
        <span v-else>✗ 账实不符，请检查</span>
      </p>

      <table class="tbl inner">
        <thead><tr><th>姓名</th><th>参保类型</th><th>核实方式</th><th>核实结论</th><th>处置</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="r in summary.records" :key="r.id">
            <td><b>{{ r.name }}</b></td>
            <td>{{ INSURANCE_TYPE[r.type] || '未知' }}</td>
            <td>{{ r.method ? (VERIFY_METHOD[r.method] || r.method) : '—' }}</td>
            <td>{{ insText(r.conclusion) }}</td>
            <td>{{ r.closedScope === 'this_round' ? '本轮完成' : r.closedScope === 'no_follow_up' ? '不再跟进' : '—' }}</td>
            <td class="ops">
              <button v-if="!r.conclusion" class="mini" @click="verify(r.id, 'resident_paid', 'resident')">居民已缴</button>
              <button v-if="!r.conclusion" class="mini" @click="verify(r.id, 'employee_insured', 'employee')">职工医保</button>
              <button v-if="!r.conclusion" class="mini" @click="verify(r.id, 'unreachable', 'unknown')">联系不上</button>
              <button v-if="r.conclusion && r.conclusion !== 'unreachable' && !r.closedScope" class="mini" @click="close(r.id)">销号</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="msg" class="msg">{{ msg }}</p>
    </div>
  </div>
</template>

<style scoped>
.page { max-width: 980px; }
h2 { font-size: 18px; margin: 0 0 6px; }
.hint { color: #8a968e; font-size: 13px; margin: 0 0 12px; }
.err { color: #be4a3f; font-size: 13px; }
.tbl { width: 100%; border-collapse: collapse; background: #fff; border-radius: 14px; overflow: hidden; }
th, td { padding: 10px 12px; border-bottom: 1px solid #f2efe8; font-size: 13px; text-align: left; }
th { background: #faf9f6; color: #8a968e; font-weight: 500; }
.card { background: #fff; border-radius: 14px; padding: 16px; margin-top: 16px; border: 1px solid #efece5; }
.sum.ok { color: #0a7539; }
.sum.bad { color: #be4a3f; }
.inner { margin-top: 8px; }
.ops { white-space: nowrap; }
.mini { border: 1px solid #dfe6e1; background: #f6fbf8; color: #17724f; border-radius: 8px; padding: 3px 9px; margin-right: 4px; font-size: 12px; cursor: pointer; }
.msg { color: #c2703d; font-size: 13px; margin-top: 8px; }
</style>
