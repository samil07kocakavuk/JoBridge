import { createApp } from 'vue';
import { createPinia } from 'pinia';
import ElementPlus from 'element-plus';
import tr from 'element-plus/es/locale/lang/tr';
import 'element-plus/dist/index.css';
import App from './App.vue';
import router from './router';
import './style.css';

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.use(ElementPlus, { locale: tr });
app.mount('#app');
