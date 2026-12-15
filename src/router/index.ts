import { createRouter, createWebHistory } from 'vue-router';

const routes = [
  { path: '/', name: 'landing', component: () => import('@/views/Landing.vue') },
  { path: '/capture', name: 'capture', component: () => import('@/views/Capture.vue') },
  { path: '/review', name: 'review', component: () => import('@/views/Review.vue') },
  { path: '/assign', name: 'assign', component: () => import('@/views/Assign.vue') },
  { path: '/adjust', name: 'adjust', component: () => import('@/views/Adjust.vue') },
  { path: '/pay', name: 'pay', component: () => import('@/views/Pay.vue') },
  { path: '/summary', name: 'summary', component: () => import('@/views/Summary.vue') },
  { path: '/share/:token?', name: 'share', component: () => import('@/views/GuestShare.vue'), meta: { noindex: true } },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

// Keep shared/guest pages out of search-engine indexes (PRD §6.5).
router.afterEach((to) => {
  const robots = document.querySelector('meta[name="robots"]');
  if (to.meta?.noindex) {
    if (robots) robots.setAttribute('content', 'noindex, nofollow');
    else {
      const m = document.createElement('meta');
      m.name = 'robots'; m.content = 'noindex, nofollow';
      document.head.appendChild(m);
    }
  } else if (robots) {
    robots.setAttribute('content', 'index, follow');
  }
});

export default router;
