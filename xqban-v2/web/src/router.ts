import { createRouter, createWebHistory } from 'vue-router';
import { useAuth } from './stores/auth';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('./views/Login.vue') },
    { path: '/', redirect: '/orders' },
    { path: '/orders', component: () => import('./views/Orders.vue'), meta: { roles: ['village', 'agent', 'town'] } },
    { path: '/orders/:no', component: () => import('./views/OrderDetail.vue'), meta: { roles: ['village', 'agent', 'town'] } },
    { path: '/handoffs', component: () => import('./views/Handoffs.vue'), meta: { roles: ['village', 'agent', 'town'] } },
    { path: '/insurance', component: () => import('./views/Insurance.vue'), meta: { roles: ['village', 'agent', 'town'] } },
    { path: '/purchase', component: () => import('./views/Purchase.vue'), meta: { roles: ['village', 'agent'] } },
  ],
});

router.beforeEach((to) => {
  const auth = useAuth();
  if (to.path !== '/login' && (!auth.token || !auth.user)) return '/login';
  const roles = to.meta.roles as string[] | undefined;
  if (roles && auth.user && !roles.includes(auth.user.role)) return '/orders';
  return true;
});
