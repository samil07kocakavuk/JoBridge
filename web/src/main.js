import { createApp } from 'vue';
import { createPinia } from 'pinia';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import App from './App.vue';
import router from './router';
import { initTheme } from './composables/useTheme';
import { initLocale } from './composables/useLocale';
import './style.css';

initTheme();
initLocale();

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount('#app');
