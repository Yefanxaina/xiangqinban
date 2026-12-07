<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useAuth } from './stores/auth';
import { ROLE_TEXT } from './utils/status';
const roleText = ROLE_TEXT;

const auth = useAuth();
const router = useRouter();

function logout() {
  auth.logout();
  router.replace('/login');
}
</script>

<template>
  <div class="app">
    <header v-if="auth.token" class="top">
      <strong>乡亲办 · 工作台</strong>
      <nav>
        <router-link to="/orders">工单</router-link>
        <router-link to="/handoffs">转交待办</router-link>
        <router-link to="/insurance">医保台账</router-link>
        <router-link v-if="auth.user?.role !== 'town'" to="/purchase">代买代送</router-link>
      </nav>
      <span class="who">{{ auth.user?.name }}（{{ roleText[auth.user?.role || ""] || auth.user?.role }}）</span>
      <span class="demo">演示数据 · 全部虚构</span>
      <button type="button" @click="logout">退出登录</button>
    </header>
    <main><router-view /></main>
  </div>
</template>

<style>
body { margin: 0; font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; background: #f4f2ed; color: #17241f; }
.top { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; padding: 12px 20px; background: #fff; border-bottom: 1px solid #e7e2d8; }
.top nav { display: flex; gap: 12px; }
.top a { color: #3c4b43; text-decoration: none; font-size: 14px; }
.top a.router-link-active { color: #17724f; font-weight: 600; }
.who { margin-left: auto; font-size: 13px; color: #8a968e; }
.demo { font-size: 12px; color: #a9620d; background: #fff7ea; border-radius: 999px; padding: 3px 10px; }
main { padding: 20px; }
</style>
