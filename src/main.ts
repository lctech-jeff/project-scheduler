import { createApp } from 'vue'
import App from './App.vue'
import { todayString } from './domain/calendar'
import { browserStorage } from './domain/storage'
import './style.css'

createApp(App, { storage: browserStorage(), today: todayString() }).mount('#app')
