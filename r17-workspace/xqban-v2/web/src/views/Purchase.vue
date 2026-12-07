<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api } from '../api/client';
import { purchaseText, stateText } from '../utils/status';

interface Order { no: string; itemName: string; platformState: string; elderId: string }
interface Purchase {
  id: string; orderNo: string; status: string;
  quoteAmount: number; paidAmount: number; refundedAmount: number; diff: number;
  items: { name: string; qty: number; unitPrice: number; amount: number }[];
  payments: { kind: string; amount: number; method: string }[];
}

const orders = ref<Order[]>([]);
const orderNo = ref('');
const purchase = ref<Purchase | null>(null);
const busy = ref(false);
const msg = ref('');
const err = ref('');

const itemName = ref('');
const qty = ref(1);
const price = ref(0);

const yuan = (c: number) => (c / 100).toFixed(2);
const hasPurchase = computed(() => !!purchase.value);
const canCreate = computed(() => !!orderNo.value && orders.value.some(o => o.no === orderNo.value && /代买|代送/.test(o.itemName))); 
const canItems = computed(() => hasPurchase.value && purchase.value!.status === 'quoting');
const canQuote = computed(() => canItems.value && (purchase.value?.items.length || 0) > 0);
const canConfirm = computed(() => hasPurchase.value && !!purchase.value!.quoteAmount && purchase.value!.status === 'quoting');
const canPay = computed(() => hasPurchase.value && purchase.value!.status === 'confirmed' && purchase.value!.diff < 0);
const canSign = computed(() => hasPurchase.value && ['confirmed', 'buying', 'delivering'].includes(purchase.value!.status));
const canSettle = computed(() => hasPurchase.value && purchase.value!.status === 'signed' && purchase.value!.diff === 0);

async function loadOrders() {
  const data = await api.get<{ items: Order[] }>('/orders?limit=50');
  orders.value = data.items.filter((o) => !['done', 'terminated'].includes(o.platformState));
  const eligible = orders.value.find(o => /代买|代送/.test(o.itemName));
  if (!orderNo.value && eligible) orderNo.value = eligible.no;
  if (orderNo.value) await loadExisting();
}

async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  msg.value = '';
  err.value = '';
  try { await fn(); } catch (e) { err.value = (e as Error).message; } finally { busy.value = false; }
}

async function loadExisting() {
  purchase.value = null;
  if (!orderNo.value) return;
  const result = await api.get<{items: Purchase[]}>(`/purchase/orders?orderNo=${encodeURIComponent(orderNo.value)}`);
  if (result.items.length) {
    purchase.value = result.items[0];
    msg.value = '已恢复关联代买订单 ' + purchase.value.id;
  }
}

const create = () => run(async () => {
  if (!canCreate.value) { err.value = '请先选择有效的代买代送服务工单'; return; }
  const r = await api.post<{ purchaseId: string }>('/purchase/orders', { orderNo: orderNo.value });
  purchase.value = await api.get<Purchase>(`/purchase/orders/${r.purchaseId}`);
  msg.value = '已建代买单 ' + r.purchaseId;
});

const addItem = () => run(async () => {
  if (!canItems.value) { err.value = '请先建单'; return; }
  if (!itemName.value.trim() || !Number.isInteger(Number(qty.value)) || qty.value <= 0 || !Number.isSafeInteger(Number(price.value)) || price.value <= 0) { err.value = '商品名必填，单价必须是整数分'; return; }
  purchase.value = await api.post<Purchase>(`/purchase/orders/${purchase.value!.id}/items`, {
    name: itemName.value, qty: qty.value, unitPrice: Number(price.value),
  });
  msg.value = `已加：${itemName.value} × ${qty.value}`;
  itemName.value = '';
});

const quote = () => run(async () => {
  if (!canQuote.value) { err.value = '请先添加商品'; return; }
  purchase.value = await api.post<Purchase>(`/purchase/orders/${purchase.value!.id}/quote`);
  msg.value = '已报价，等待确认';
});
const confirm = () => run(async () => {
  if (!canConfirm.value) { err.value = '当前订单不可确认'; return; }
  purchase.value = await api.post<Purchase>(`/purchase/orders/${purchase.value!.id}/confirm`);
  msg.value = '报价已确认';
});
const pay = () => run(async () => {
  if (!canPay.value) { err.value = '请先确认报价，或当前已无待支付金额'; return; }
  const p = purchase.value!;
  purchase.value = await api.post<Purchase>(`/purchase/orders/${p.id}/pay`, {
    amount: p.quoteAmount - p.paidAmount + p.refundedAmount,
    method: 'cash',
  });
  msg.value = '已登记支付';
});
const sign = () => run(async () => {
  if (!canSign.value) { err.value = '当前订单不可签收'; return; }
  if (!purchase.value || purchase.value.orderNo !== orderNo.value) { err.value = '订单与关联工单不匹配'; return; }
  // 仅为演示凭据引用；未上传真实照片，不可标记为真实签收。
  const ev = await api.post<{ evidenceId: string }>('/evidence', {
    orderNo: orderNo.value, type: 'service_photo', fileRef: 'photo-demo', mime: 'image/jpeg', size: 102400,
  });
  purchase.value = await api.post<Purchase>(`/purchase/orders/${purchase.value!.id}/sign`, { evidenceId: ev.evidenceId });
  msg.value = '演示签收记录已登记（非真实照片上传）';
});
const settle = () => run(async () => {
  if (!canSettle.value) { err.value = '签收及金额平衡后才能结算'; return; }
  purchase.value = await api.post<Purchase>(`/purchase/orders/${purchase.value!.id}/settle`);
  msg.value = '已结算';
});

onMounted(() => run(loadOrders));
</script>

<template>
  <div class="page">
    <h2>代买代送</h2>
    <p class="hint">流程：选工单 → 建单 → 加商品 → 报价 → 老人/家属确认 → 支付 → 签收（拍照）→ 结算</p>

    <div class="card">
      <label class="row">
        <span class="lbl">关联工单</span>
        <select v-model="orderNo" :disabled="hasPurchase || busy" @change="run(loadExisting)">
          <option value="">请选择</option>
          <option v-for="o in orders.filter(o => /代买|代送/.test(o.itemName))" :key="o.no" :value="o.no">
            {{ o.no }} · {{ o.itemName }}（{{ stateText(o.platformState) }}）
          </option>
        </select>
        <button class="btn" :disabled="!canCreate || hasPurchase || busy" @click="create">建单</button>
      </label>

      <div class="row">
        <span class="lbl">商品</span>
        <input v-model="itemName" placeholder="商品名" :disabled="!canItems" />
        <input v-model.number="qty" type="number" min="1" class="n" :disabled="!canItems" />
        <input v-model.number="price" type="number" min="0" class="n" placeholder="单价(分)" :disabled="!canItems" />
        <button class="btn" :disabled="!canItems || busy" @click="addItem">加商品</button>
      </div>

      <div class="row actions">
        <button class="btn" :disabled="!canQuote || busy" @click="quote">出报价</button>
        <button class="btn" :disabled="!canConfirm || busy" @click="confirm">确认报价</button>
        <button class="btn" :disabled="!canPay || busy" @click="pay">支付</button>
        <button class="btn" :disabled="!canSign || busy" @click="sign">签收（拍照）</button>
        <button class="btn" :disabled="!canSettle || busy" @click="settle">结算</button>
      </div>

      <p class="hint">操作按后端角色权限执行：报价需村委/代办员，确认需老人/授权家属；签收当前仅为演示凭据。</p>
      <p v-if="err" class="err">{{ err }}</p>
      <p v-if="msg" class="ok">{{ msg }}</p>
    </div>

    <div v-if="purchase" class="card">
      <div class="head">
        <b>{{ purchase.id }}</b>
        <span class="pill">{{ purchaseText(purchase.status) }}</span>
      </div>
      <table class="tbl">
        <thead><tr><th>商品</th><th>数量</th><th>单价(元)</th><th>小计(元)</th></tr></thead>
        <tbody>
          <tr v-for="(i, k) in purchase.items" :key="k">
            <td>{{ i.name }}</td><td>{{ i.qty }}</td><td>{{ yuan(i.unitPrice) }}</td><td>{{ yuan(i.amount) }}</td>
          </tr>
          <tr v-if="!purchase.items.length"><td colspan="4" class="empty">还没有商品</td></tr>
        </tbody>
      </table>
      <div class="sums">
        <span>报价 <b>{{ yuan(purchase.quoteAmount) }}</b></span>
        <span>已付 <b>{{ yuan(purchase.paidAmount) }}</b></span>
        <span>已退 <b>{{ yuan(purchase.refundedAmount) }}</b></span>
        <span :class="['diff', purchase.diff === 0 ? 'ok' : 'bad']">差额 <b>{{ yuan(purchase.diff) }}</b></span>
      </div>
      <p v-if="purchase.status === 'signed' && purchase.diff !== 0" class="err">金额不平，不能结算</p>
    </div>
  </div>
</template>

<style scoped>
.page { max-width: 860px; }
.hint { color: #8a968e; font-size: 13px; }
.card { background: #fff; border-radius: 14px; padding: 16px; margin-top: 14px; border: 1px solid #efece5; }
.row { display: flex; gap: 8px; align-items: center; margin-bottom: 10px; }
.lbl { width: 64px; font-size: 13px; color: #8a968e; flex: none; }
select, input { height: 34px; border: 1px solid #e7e2d8; border-radius: 8px; padding: 0 10px; font-size: 13px; flex: 1; min-width: 0; }
input.n { max-width: 100px; flex: none; }
.btn { height: 34px; padding: 0 14px; border: 0; border-radius: 8px; background: #17724f; color: #fff; font-size: 13px; cursor: pointer; }
.btn:disabled { background: #dfe6e1; color: #9aa79f; cursor: not-allowed; }
.actions { flex-wrap: wrap; }
.err { color: #be4a3f; font-size: 13px; margin: 6px 0 0; }
.ok { color: #0a7539; font-size: 13px; margin: 6px 0 0; }
.head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.pill { background: #eef2ef; border-radius: 999px; padding: 2px 10px; font-size: 12px; color: #3c4b43; }
.tbl { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #f2efe8; font-size: 13px; }
th { color: #8a968e; font-weight: 500; }
.empty { text-align: center; color: #b7bfb7; }
.sums { display: flex; gap: 18px; margin-top: 12px; font-size: 13px; color: #3c4b43; flex-wrap: wrap; }
.sums b { font-variant-numeric: tabular-nums; }
.diff.ok b { color: #0a7539; }
.diff.bad b { color: #be4a3f; }
</style>
