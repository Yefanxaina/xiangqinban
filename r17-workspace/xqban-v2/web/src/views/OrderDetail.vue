<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api, ApiError } from '../api/client';
import { useAuth } from '../stores/auth';
import { stateText, stateTone, resultText, lineText, sourceText } from '../utils/status';

const route = useRoute();
const auth = useAuth();
const orderPath = computed(() => '/orders/' + encodeURIComponent(String(route.params.no)));
interface Evidence { id: string; type: string; verified: boolean; at: number }
interface Material { id?: string; name: string; status: string; evidence?: Array<{ id: string; verified: boolean }> }
interface Receipt { id: string; source: string; result: string; evidenceId?: string; verified: boolean }
interface Detail {
  order: { itemName: string; itemCode?: string; canonicalItemCode?: string; no: string; line: string; source: string; platformState: string; businessConclusion: string; resultSource: string; evidenceVerified: boolean; ledgerConclusion?: string; assignee?: string; assigneeId?: string; officialReceipt?: { id: string; result: string } | null };
  nextAction?: { key: string; roles: string[]; label: string };
  handoff?: { status: string; toOrg: string; reason?: string } | null;
  confirmation?: { at: number } | null;
  timeline: Array<{ from: string; to: string; actor?: string; reason?: string; at: number }>;
  evidence: Evidence[];
}
const data = ref<Detail | null>(null);
const materials = ref<Material[]>([]);
const targets = ref<Array<{ org: string }>>([]);
const receipts = ref<Receipt[]>([]);
const err = ref('');
const msg = ref('');
const busy = ref(false);
const requests = ref('');
const requestNote = ref('');
const toOrg = ref('');
const handoffNote = ref('');
const receiptSource = ref('');
const receiptNumber = ref('');
const receiptResult = ref('');
const receiptFile = ref<File | null>(null);
const verifyNote = ref('');

const sender = computed(() => auth.user?.role === 'village' || auth.user?.role === 'agent');
const owner = computed(() => data.value?.order.assigneeId === auth.user?.id);
const canReview = computed(() => !!data.value && owner.value &&
  (sender.value || auth.user?.role === 'town') &&
  ['processing', 'need_materials', 'awaiting_external'].includes(data.value.order.platformState) &&
  data.value.handoff?.status !== 'pending');
const institutional = computed(() => data.value?.handoff?.status === 'accepted' && auth.user?.role === 'town');
const statusOf = (status: string) => ({ pending: '待签收', accepted: '已签收', returned: '已退回' }[status] || status);
const resultOf = (result: string) => ({ success: '通过', failed: '未通过', need_materials: '需补件' }[result] || result);

let loadVersion = 0;
async function load() {
  const version = ++loadVersion;
  const path = orderPath.value;
  err.value = '';
  try {
    const detail = await api.get<Detail>(path);
    const [checklist, offices, verifiedReceipts] = await Promise.all([
      api.get<{ items: Material[] }>(path + '/checklist'),
      sender.value && detail.order.platformState === 'processing' && detail.handoff?.status !== 'pending' && detail.handoff?.status !== 'accepted'
        ? api.get<{ items: Array<{ org: string }> }>(path + '/handoff-targets').catch((e) => {
          if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return { items: [] };
          throw e;
        }) : { items: [] },
      api.get<{ items: Receipt[] }>(path + '/receipts'),
    ]);
    if (version !== loadVersion) return;
    data.value = detail;
    materials.value = checklist.items;
    targets.value = offices.items;
    receipts.value = verifiedReceipts.items;
    if (!targets.value.some((office) => office.org === toOrg.value)) toOrg.value = '';
  } catch (e) {
    if (version === loadVersion) err.value = (e as Error).message;
  }
}
watch(orderPath, () => { data.value = null; msg.value = ''; void load(); }, { immediate: true });

async function update(action: () => Promise<unknown>, result: string) {
  if (busy.value) return;
  busy.value = true;
  const path = orderPath.value;
  msg.value = '';
  err.value = '';
  try {
    await action();
    if (orderPath.value !== path) return;
    msg.value = result;
    await load();
  } catch (e) {
    if (orderPath.value === path) err.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

function requestMaterials() {
  const missing = requests.value.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
  if (!missing.length) { err.value = '请填写缺少的材料名称'; return; }
  void update(async () => {
    await api.post(orderPath.value + '/need-materials', { missing, note: requestNote.value });
    requests.value = '';
    requestNote.value = '';
  }, '已登记原工单的补件要求');
}

function registerReceipt() {
  const file = receiptFile.value;
  if (!file || file.size > 1024 * 1024) { err.value = '请选择不超过 1MB 的回执文件'; return; }
  const path = orderPath.value;
  const orderNo = data.value?.order.no;
  void update(async () => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('无法读取回执文件'));
      reader.readAsDataURL(file);
    });
    if (orderPath.value !== path) return;
    const ev = await api.post<{ evidenceId: string }>('/evidence/upload', {
      orderNo, material: '官方回执', mime: file.type, dataBase64: dataUrl.split(',', 2)[1], type: 'receipt',
    });
    await api.post(path + '/receipts', {
      source: receiptSource.value.trim(), bizNo: receiptNumber.value.trim(),
      result: receiptResult.value, evidenceId: ev.evidenceId,
    });
    receiptFile.value = null;
  }, '已登记回执，待核验');
}

async function openEvidence(id: string) {
  try {
    const res = await fetch('/api/v1/evidence/' + encodeURIComponent(id) + '/file', {
      headers: { Authorization: 'Bearer ' + auth.token },
    });
    if (!res.ok) throw new Error('无法读取文件，请确认当前工单权限');
    const file = await res.blob();
    const suffix = ({ 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as Record<string,string>)[file.type];
    if (!suffix) throw new Error('无法识别文件类型');
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = id + '.' + suffix;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) {
    err.value = (e as Error).message;
  }
}
</script>

<template>
  <div v-if="data" class="page">
    <RouterLink to="/orders">返回工单中心</RouterLink>
    <h2>{{ data.order.itemName }}</h2>
    <p class="meta">
      <span class="mono">{{ data.order.no }}</span>
      · {{ lineText[data.order.line] || data.order.line }}
      · {{ sourceText[data.order.source] || data.order.source }}
    </p>

    <div class="panel">
      <div class="kv"><span>平台状态</span><b :class="['pill', stateTone(data.order.platformState)]">{{ stateText(data.order.platformState) }}</b></div>
      <div class="kv"><span>业务结论</span><b>{{ resultText(data.order) }}</b></div>
      <div class="kv"><span>结果来源</span><b>{{ data.order.officialReceipt ? '已核验官方回执' : data.order.resultSource === 'manual' ? '人工登记' : '暂无已核验官方回执' }}</b></div>
      <div class="kv"><span>凭证核验</span><b>{{ data.order.evidenceVerified ? '已核验' : '未核验' }}</b></div>
      <div class="kv"><span>台账结论</span><b>{{ data.order.ledgerConclusion || '待跟进' }}</b></div>
      <div class="kv"><span>当前负责人</span><b>{{ data.order.assignee || '待分派' }}</b></div>
      <div class="kv"><span>下一步</span><b>{{ data.nextAction?.label || stateText(data.order.platformState) }}</b></div>
      <div v-if="data.handoff" class="kv"><span>机构转交</span><b>{{ data.handoff.toOrg }} · {{ statusOf(data.handoff.status) }} {{ data.handoff.reason || '' }}</b></div>
      <div v-if="data.confirmation" class="kv"><span>申请人确认</span><b>{{ new Date(data.confirmation.at).toLocaleString() }}</b></div>
    </div>

    <button v-if="sender && data.order.platformState === 'pending_accept'" type="button" class="btn" :disabled="busy" @click="update(() => api.post(orderPath + '/accept'), '工单已受理')">受理工单</button>
    <p v-if="msg" class="ok">{{ msg }}</p>
    <p v-if="err" class="err" role="alert">{{ err }}</p>

    <section v-if="canReview" class="panel actions">
      <h3>材料预审</h3>
      <ul v-if="materials.length">
        <li v-for="item in materials" :key="item.id || item.name">
          {{ item.name }} · {{ ({ missing: '待补交', pending: '待核验', verified: '已核验' })[item.status as 'missing'|'pending'|'verified'] || item.status }}
          <template v-for="ev in item.evidence?.filter(e => !e.verified)" :key="ev.id">
            <button type="button" :disabled="busy" @click="openEvidence(ev.id)">下载核验材料</button>
            <button type="button" :disabled="busy" @click="update(() => api.post('/evidence/' + encodeURIComponent(ev.id) + '/verify'), '材料已核验')">核验材料</button>
          </template>
        </li>
      </ul>
      <form v-if="data.order.platformState !== 'need_materials'" @submit.prevent="requestMaterials">
        <label>缺件名称（每行一项）<textarea v-model="requests" rows="2" maxlength="600" required></textarea></label>
        <label>补件说明<input v-model.trim="requestNote" maxlength="300"></label>
        <button type="submit" class="btn" :disabled="busy">发起补件</button>
      </form>
      <button v-else type="button" class="btn" :disabled="busy || materials.some(m => m.status !== 'verified')"
        @click="update(() => api.post(orderPath + '/materials-complete'), '材料齐备，恢复办理')">确认材料齐备</button>
    </section>

    <section v-if="canReview && targets.length" class="panel actions">
      <h3>转交镇便民中心</h3>
      <form @submit.prevent="update(() => api.post(orderPath + '/handoffs', { toOrg, note: handoffNote }), '已发出转交，等待签收')">
        <label>接收机构<select v-model="toOrg" required><option value="">请选择</option><option v-for="office in targets" :key="office.org" :value="office.org">{{ office.org }}</option></select></label>
        <label>转交说明<input v-model.trim="handoffNote" maxlength="300" required></label>
        <button type="submit" class="btn" :disabled="busy">提交转交</button>
      </form>
    </section>

    <section v-if="institutional && (canReview || receipts.length)" class="panel actions">
      <h3>结果回执</h3>
      <p>登记线下收到的官方文件。回执核验后才能作为结果依据。</p>
      <form v-if="canReview" @submit.prevent="registerReceipt">
        <label>出具部门<input v-model.trim="receiptSource" required maxlength="100"></label>
        <label>官方业务编号<input v-model.trim="receiptNumber" required maxlength="100"></label>
        <label>回执结论<select v-model="receiptResult" required><option value="">请选择</option><option value="success">通过</option><option value="failed">未通过</option><option value="need_materials">需补件</option></select></label>
        <label>回执文件<input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" required @change="receiptFile = ($event.target as HTMLInputElement).files?.[0] || null"></label>
        <button type="submit" class="btn" :disabled="busy">登记回执</button>
      </form>
      <label v-if="canReview && receipts.some(r => !r.verified)">核验依据<input v-model.trim="verifyNote" maxlength="300"></label>
      <div v-for="receipt in receipts" :key="receipt.id">
        {{ receipt.source }} · {{ resultOf(receipt.result) }} · {{ receipt.verified ? '已核验' : '待核验' }}
        <button v-if="receipt.evidenceId" type="button" :disabled="busy" @click="openEvidence(receipt.evidenceId)">下载回执文件</button>
        <button v-if="canReview && !receipt.verified" type="button" class="btn" :disabled="busy || !verifyNote"
          @click="update(() => api.post('/receipts/' + encodeURIComponent(receipt.id) + '/verify', { note: verifyNote }), '回执已核验')">核验回执</button>
        <button v-if="canReview && receipt.verified && receipt.evidenceId && ['success','failed'].includes(receipt.result)" type="button" class="btn" :disabled="busy"
          @click="update(() => api.post(orderPath + '/complete', { resultSource: 'official', businessConclusion: receipt.result, evidenceId: receipt.evidenceId }), '已记录办理结果')">登记办结结果</button>
      </div>
    </section>

    <h3>状态流水</h3>
    <ul class="timeline">
      <li v-for="(t, i) in data.timeline" :key="i">
        <span class="dot" />
        <span>{{ stateText(t.from) }} → <b>{{ stateText(t.to) }}</b></span>
        <span class="who">{{ t.actor }} {{ t.reason }}</span>
        <span class="at">{{ new Date(t.at).toLocaleString() }}</span>
      </li>
    </ul>

    <h3>证据（{{ data.evidence.length }}）</h3>
    <ul class="ev">
      <li v-for="e in data.evidence" :key="e.id">
        {{ e.type }} · {{ e.verified ? '已核验' : '待核验' }} · {{ new Date(e.at).toLocaleString() }}
      </li>
      <li v-if="!data.evidence.length" class="empty">暂无证据</li>
    </ul>
  </div>
  <p v-else-if="err" class="err">{{ err }}</p>
  <p v-else>加载中…</p>
</template>

<style scoped>
.page { max-width: 760px; }
h2 { font-size: 18px; margin: 0 0 6px; }
.meta { color: #8a968e; font-size: 12px; margin: 0 0 14px; }
.mono { font-family: ui-monospace, Consolas, monospace; }
.panel { background: #fff; border-radius: 14px; padding: 6px 16px; border: 1px solid #efece5; }
.actions { margin-block: 12px; padding-block: 10px; }
.actions form, .actions label { display: grid; gap: 5px; max-width: 420px; }
.actions :is(input, select, textarea) { font: inherit; padding: 6px; }
.kv { display: flex; gap: 12px; padding: 9px 0; border-bottom: 1px dashed #f2efe8; font-size: 13px; }
.kv:last-child { border-bottom: 0; }
.kv span { width: 84px; color: #8a968e; flex: none; }
.pill { border-radius: 999px; padding: 2px 10px; font-size: 12px; }
.pill.muted { background: #f0efe9; color: #6b6f68; }
.pill.info { background: #e8eff6; color: #2f6fa8; }
.pill.warn { background: #faede2; color: #c2703d; }
.pill.ok { background: #e8f1ec; color: #17724f; }
.pill.danger { background: #f8e9e7; color: #be4a3f; }
.btn { margin: 14px 0; height: 36px; padding: 0 16px; border: 0; border-radius: 9px; background: #17724f; color: #fff; cursor: pointer; }
.ok { color: #0a7539; font-size: 13px; }
.err { color: #be4a3f; font-size: 13px; }
h3 { font-size: 14px; margin: 18px 0 8px; color: #3c4b43; }
.timeline { list-style: none; padding: 0; margin: 0; }
.timeline li { display: flex; gap: 8px; align-items: center; padding: 8px 0; border-bottom: 1px dashed #f2efe8; font-size: 13px; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #17724f; flex: none; }
.who { color: #8a968e; }
.at { margin-left: auto; color: #8a968e; font-size: 12px; }
.ev { list-style: none; padding: 0; font-size: 13px; color: #3c4b43; }
.ev li { padding: 6px 0; border-bottom: 1px dashed #f2efe8; }
.empty { color: #b7bfb7; }
</style>
