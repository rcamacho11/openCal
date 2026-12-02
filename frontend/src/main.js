import { mount } from 'svelte';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './lib/tokens.css';
import './app.css';
import './settings/controls.css';
import App from './App.svelte';

export default mount(App, { target: document.getElementById('app') });
