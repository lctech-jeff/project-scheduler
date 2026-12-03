import '@fontsource/barlow-semi-condensed/400.css'
import '@fontsource/barlow-semi-condensed/500.css'
import '@fontsource/barlow-semi-condensed/600.css'
import '@fontsource/barlow-semi-condensed/700.css'
import { createApp } from 'vue'
import App from './App.vue'
import { todayString } from './domain/calendar'
import { browserStorage } from './domain/storage'
import './style.css'

createApp(App, { storage: browserStorage(), today: todayString() }).mount('#app')
