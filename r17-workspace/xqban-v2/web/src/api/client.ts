/** 与后端契约一致：统一信封 + 幂等 + 业务错误抛出 */
export type Envelope<T> = { code: number; message: string; data: T; traceId: string };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let tokenGetter: () => string | null = () => null;
export const setTokenGetter = (fn: () => string | null) => { tokenGetter = fn; };

async function request<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = tokenGetter();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const res = await fetch(`/api/v1${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || json.code !== 0) throw new ApiError(res.status, json.message || '请求失败');
  return json.data;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, body?: unknown, key?: string) => request<T>('POST', p, body, key),
  del: <T>(p: string) => request<T>('DELETE', p),
};

/** 三层状态：只有 official 或 manual+已核验 才算业务办结 */
export const isRealClosure = (o: { businessConclusion: string; resultSource: string; evidenceVerified: boolean }) =>
  o.businessConclusion === 'success' && (o.resultSource === 'official' || (o.resultSource === 'manual' && o.evidenceVerified));

export const conclusionText = (o: { businessConclusion: string; resultSource: string; evidenceVerified: boolean }) => {
  if (o.resultSource === 'mock') return '模拟业务结果（演示）';
  if (isRealClosure(o)) return o.resultSource === 'official' ? '业务已办结（官方回执）' : '业务已办结（人工登记·凭据已核验）';
  if (o.businessConclusion === 'na') return '无需办理';
  if (o.businessConclusion === 'failed') return '未通过';
  if (o.businessConclusion === 'pending') return '已提交，待机构确认';
  return '结果未知';
};
