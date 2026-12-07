import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { useAuth } from './stores/auth';
import './style.css';

async function bootstrap() {
  const pinia = createPinia();
  const app = createApp(App).use(pinia);

  // 演示 / E2E：?as=手机号 先登录再挂载，避免路由守卫把人踢到 /login
  const auth = useAuth();
  await auth.restore();
  const as = new URLSearchParams(location.search).get('as');
  if (as && !auth.token) {
    try { await auth.login(as); } catch { /* 登录失败则按正常流程走 */ }
  }

  app.use(router);
  await router.isReady();
  app.mount('#app');
}

bootstrap();
