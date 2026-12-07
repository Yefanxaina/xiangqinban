<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from '../stores/auth';

const phone = ref('13800000003');
const err = ref('');
const auth = useAuth();
const router = useRouter();

async function submit() {
  err.value = '';
  try {
    await auth.login(phone.value);
    router.replace('/orders');
  } catch (e) {
    err.value = (e as Error).message;
  }
}
</script>

<template>
  <div class="box">
    <h2>登录工作台</h2>
    <input v-model="phone" placeholder="手机号" />
    <button @click="submit">登录</button>
    <p v-if="err" class="err">{{ err }}</p>
    <p class="tip">演示账号：村委 13800000003 / 代办员 13800000002 / 镇级 13800000012</p>
  </div>
</template>

<style scoped>
.box { max-width: 360px; margin: 80px auto; background: #fff; padding: 24px; border-radius: 16px; display: flex; flex-direction: column; gap: 12px; }
input { height: 40px; border: 1px solid #e7e2d8; border-radius: 10px; padding: 0 12px; }
button { height: 42px; border: 0; border-radius: 10px; background: #17724f; color: #fff; font-size: 15px; }
.err { color: #be4a3f; font-size: 13px; }
.tip { color: #8a968e; font-size: 12px; }
</style>
