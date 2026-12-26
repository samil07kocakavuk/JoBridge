import { createApp } from 'vue';
import { createPinia } from 'pinia';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import 'flag-icons/css/flag-icons.min.css';
import App from './App.vue';
import router from './router';
import { slidingMenuDirective, initGlobalSlidingDropdowns } from './directives/slidingMenu';
import { initGlobalAutoGrowTextareas } from './directives/autoGrow';
import { initGlobalSelectInputFilters } from './directives/selectInputFilter';
import { initTheme } from './composables/useTheme';
import { initLocale } from './composables/useLocale';
import { initTimezone } from './composables/useTimezone';
import './style.css';

initTheme();
initLocale();
initTimezone();
initGlobalSlidingDropdowns();
initGlobalAutoGrowTextareas();
initGlobalSelectInputFilters();

const app = createApp(App);
app.directive('sliding-menu', slidingMenuDirective);
app.use(createPinia());
app.use(router);
app.mount('#app');
